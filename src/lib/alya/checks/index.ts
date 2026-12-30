import { findDuplicates, DUPLICATE_WINDOW_DAYS } from "@/lib/alya/checks/duplicate";
import { byLargest } from "@/lib/alya/checks/finding";
import { findPending, getPosDrafts, loadPostedState, PENDING_ATTENTION_DAYS } from "@/lib/alya/checks/missing";
import { findCappedSources, POS_ROW_LIMIT } from "@/lib/alya/checks/sourceVolume";
import { findUnbalanced } from "@/lib/alya/checks/unbalanced";
import { findWrongAccounts, getPosRecalculation } from "@/lib/alya/checks/wrongAccount";
import { loadEntriesByDate, loadEntriesByPeriod } from "@/lib/alya/data/jurnal";
import { safeErrorMessage } from "@/lib/alya/errors";
import { addDays, periodRange } from "@/lib/alya/period";
import type { AlyaActor, CheckKey, CheckResult, JournalEntry } from "@/lib/alya/types";

export const CHECK_KEYS: CheckKey[] = ["tidak_seimbang", "belum_dijurnal", "dobel", "salah_akun"];

const TITLES: Record<CheckKey, string> = {
  tidak_seimbang: "Debit dan kredit tidak sama",
  belum_dijurnal: "Menunggu konfirmasi",
  dobel: "Dugaan jurnal dobel",
  salah_akun: "Dugaan salah akun",
};
const SCOPE: Record<CheckKey, string> = {
  tidak_seimbang: "total debit dan kredit tiap jurnal",
  belum_dijurnal: "draft di antrean Jurnal Umum POS, dicek ulang ke tabel jurnal",
  dobel: `jurnal dengan akun dan nominal sama dalam ${DUPLICATE_WINDOW_DAYS} hari yang keterangan, invoice, atau SN-nya sama`,
  salah_akun: "akun dibanding hitungan ulang POS, sisi pendapatan dan biaya, pasangan akun modal, dan kas per cabang",
};

// Satu pengecekan yang gagal hanya menandai dirinya "belum selesai".
async function runCheck(
  key: CheckKey,
  run: (r: CheckResult) => Promise<void>
): Promise<CheckResult> {
  const result: CheckResult = {
    key,
    judul: TITLES[key],
    selesai: true,
    alasan_belum_selesai: [],
    peringatan: [],
    yang_dicek: SCOPE[key],
    temuan: [],
    catatan: [],
  };
  try {
    await run(result);
  } catch (err) {
    markUnfinished(result, err);
  }
  return result;
}

function markUnfinished(result: CheckResult, err: unknown): void {
  result.selesai = false;
  result.alasan_belum_selesai.push(safeErrorMessage(err));
}

export async function runChecks(actor: AlyaActor, period: string, keys: CheckKey[]): Promise<CheckResult[]> {
  // Dibaca sekali, dipakai tiga pengecekan.
  let entriesPromise: Promise<JournalEntry[]> | null = null;
  const entries = () => (entriesPromise ??= loadEntriesByPeriod(period));
  const jurnalCount = (n: number) => `${n.toLocaleString("id-ID")} jurnal`;

  const runners: Record<CheckKey, (r: CheckResult) => Promise<void>> = {
    tidak_seimbang: async (r) => {
      const list = await entries();
      r.yang_dicek = `${r.yang_dicek} (${jurnalCount(list.length)})`;
      r.temuan = findUnbalanced(list).sort(byLargest);
    },
    dobel: async (r) => {
      const { startDate, endDateExclusive } = periodRange(period);
      const [list, nearby] = await Promise.all([
        entries(),
        loadEntriesByDate(addDays(startDate, -DUPLICATE_WINDOW_DAYS), addDays(endDateExclusive, DUPLICATE_WINDOW_DAYS - 1)),
      ]);
      const merged = new Map([...nearby, ...list].map((e) => [e.id, e]));
      r.yang_dicek = `${r.yang_dicek} (${jurnalCount(list.length)})`;
      r.temuan = findDuplicates([...merged.values()], period).sort(byLargest);
    },
    salah_akun: async (r) => {
      const [list, pos] = await Promise.all([
        entries(),
        getPosRecalculation(actor, period).catch((err: unknown) => {
          markUnfinished(r, err);
          return null;
        }),
      ]);
      if (pos) {
        const checked = list.filter((e) => pos.checkedIds.has(e.id)).length;
        r.yang_dicek = `${r.yang_dicek} (${checked.toLocaleString("id-ID")} dari ${jurnalCount(list.length)} diperiksa POS)`;
        if (checked < list.length) {
          r.selesai = false;
          r.alasan_belum_selesai.push(
            `Hitungan ulang POS hanya memuat ${checked.toLocaleString("id-ID")} dari ${jurnalCount(list.length)}.`
          );
        }
      }
      r.temuan = findWrongAccounts(list, pos?.expected ?? new Map()).sort(byLargest);
    },
    belum_dijurnal: async (r) => {
      const [drafts, capped] = await Promise.all([
        getPosDrafts(actor, period),
        findCappedSources(period).catch((err: unknown) => {
          markUnfinished(r, err);
          return [] as string[];
        }),
      ]);
      const pending = findPending(drafts, await loadPostedState(drafts));
      r.temuan = pending.temuan;
      r.catatan = [
        "Sumbernya antrean draft POS. Ini belum tentu kesalahan, hanya belum dikonfirmasi menjadi jurnal. " +
          `Yang lebih dari ${PENDING_ATTENTION_DAYS} hari ditandai perlu dicek. ` +
          "Kalau POS gagal membaca salah satu sumbernya, POS tidak memberi tahu Alya.",
        ...pending.catatan,
      ];
      if (capped.length > 0) {
        const limit = POS_ROW_LIMIT.toLocaleString("id-ID");
        r.selesai = false;
        r.peringatan.push(`Daftar draft mungkin belum lengkap: data ${capped.join(", ")} mencapai batas ${limit} baris di POS.`);
        r.alasan_belum_selesai.push(`Data ${capped.join(", ")} mencapai batas ${limit} baris di POS.`);
      }
    },
  };

  return Promise.all(keys.map((key) => runCheck(key, runners[key])));
}
