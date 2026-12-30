// "Menunggu konfirmasi": draft di antrean POS yang belum menjadi jurnal.
import { referenceOf } from "@/lib/alya/checks/finding";
import { loadEntriesBySource, loadServiceEntries, totalSide } from "@/lib/alya/data/jurnal";
import { invalidPosData, posGet } from "@/lib/alya/data/posClient";
import { cell, rp } from "@/lib/alya/format";
import { daysBetween, todayWIB } from "@/lib/alya/period";
import { groupTotal, isPersonal, PERSONAL_LABEL } from "@/lib/alya/privacy";
import type { AlyaActor, Finding, JournalEntry, JournalLine } from "@/lib/alya/types";

// Draft yang menunggu lebih lama dari ini ditandai "perlu dicek".
export const PENDING_ATTENTION_DAYS = 3;
const KAS_JOGJA = "121";
const KAS_ACCOUNTS = new Set(["110", "120", KAS_JOGJA]);

export type PosDraft = {
  source_type: string;
  source_id: string;
  source_category: string | null;
  tanggal: string;
  keterangan: string;
  ref: string | null;
  lines: JournalLine[];
};
export type PostedState = { keys: Set<string>; serviceEntries: JournalEntry[] };

const keyOf = (e: { source_type: string; source_id: string | null }) => `${e.source_type}:${e.source_id}`;
const isServicePayment = (d: PosDraft) => d.source_type === "SERVICE" && d.source_category === "SERVICE";
const baseId = (sourceId: string) => sourceId.split("__")[0];

export async function getPosDrafts(actor: AlyaActor, period: string): Promise<PosDraft[]> {
  const { data } = (await posGet(actor, "jurnalPending", { period })) as { data?: PosDraft[] };
  if (!Array.isArray(data) || !data.every((d) => d?.source_type && d.source_id && d.tanggal && Array.isArray(d.lines))) {
    throw invalidPosData();
  }
  return data;
}

// Cek ulang langsung ke tabel jurnal; daftar "sudah dijurnal" di POS bisa terlewat.
export async function loadPostedState(drafts: PosDraft[]): Promise<PostedState> {
  const idsByType = new Map<string, string[]>();
  for (const d of drafts) idsByType.set(d.source_type, [...(idsByType.get(d.source_type) ?? []), d.source_id]);
  const [posted, serviceEntries] = await Promise.all([
    Promise.all([...idsByType].map(([type, ids]) => loadEntriesBySource(type, ids))),
    loadServiceEntries(drafts.filter(isServicePayment).map((d) => baseId(d.source_id))),
  ]);
  return { keys: new Set(posted.flat().map(keyOf)), serviceEntries };
}

// POS tidak menghitung Kas Jogja (121) saat mengecek pembayaran service yang
// sudah dijurnal, jadi nominal draft-nya bisa berisi uang yang sudah tercatat.
function jogjaPosted(d: PosDraft, serviceEntries: JournalEntry[]) {
  const paid = serviceEntries
    .filter((e) => baseId(e.source_id ?? "") === baseId(d.source_id))
    .flatMap((e) => e.lines)
    .filter((l) => l.side === "DEBIT" && KAS_ACCOUNTS.has(l.account_code));
  const jogja = paid.filter((l) => l.account_code === KAS_JOGJA).reduce((s, l) => s + l.nominal, 0);
  return { jogja, total: paid.reduce((s, l) => s + l.nominal, 0) };
}

export function findPending(
  drafts: PosDraft[],
  posted: PostedState,
  today: string = todayWIB()
): { temuan: Finding[]; catatan: string[] } {
  const temuan: Finding[] = [];
  const catatan: string[] = [];
  const personal: PosDraft[] = [];
  const age = (d: PosDraft) => {
    const umur_hari = Math.max(0, daysBetween(d.tanggal, today));
    return { umur_hari, perlu_dicek: umur_hari > PENDING_ATTENTION_DAYS };
  };

  for (const d of drafts) {
    if (posted.keys.has(keyOf(d))) continue;
    if (isPersonal(d)) {
      personal.push(d);
      continue;
    }
    const nominal = totalSide(d.lines, "DEBIT");
    const referensi = referenceOf({ ...d, journal_no: null });
    const base = { tanggal: d.tanggal, referensi, ...age(d) };
    if (isServicePayment(d)) {
      const paid = jogjaPosted(d, posted.serviceEntries);
      const sisa = nominal - paid.jogja;
      if (paid.jogja > 0 && sisa < 1) {
        catatan.push(
          `${referensi} (${cell(d.keterangan, 60)}): sudah dijurnal, jangan dikonfirmasi lagi. Draft ini masih muncul di POS.`
        );
        continue;
      }
      if (paid.jogja > 0) {
        temuan.push({
          ...base,
          nominal: sisa,
          alasan: `Sudah dijurnal sebagian ${rp(paid.total)}, sisa ${rp(sisa)}, jangan dikonfirmasi dengan nominal penuh. (${cell(d.keterangan, 60)})`,
        });
        continue;
      }
    }
    temuan.push({ ...base, nominal, alasan: cell(d.keterangan) });
  }

  if (personal.length > 0) {
    const oldest = personal.reduce((a, b) => (a.tanggal <= b.tanggal ? a : b));
    const total = personal.reduce((s, d) => s + totalSide(d.lines, "DEBIT"), 0);
    temuan.push({
      tanggal: oldest.tanggal,
      referensi: `${personal.length} draft`,
      nominal: groupTotal(personal.length, total),
      alasan: PERSONAL_LABEL,
      ...age(oldest),
    });
  }
  temuan.sort((a, b) => a.tanggal.localeCompare(b.tanggal) || (b.nominal ?? 0) - (a.nominal ?? 0));
  return { temuan, catatan };
}
