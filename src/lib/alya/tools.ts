// Alat yang boleh dipanggil AI. Semuanya HANYA BACA.
import type Anthropic from "@anthropic-ai/sdk";
import { CHECK_KEYS, runChecks } from "@/lib/alya/checks";
import { findAccounts, getBukuBesar } from "@/lib/alya/data/bukuBesar";
import { compareLabaRugi } from "@/lib/alya/data/compare";
import { loadAccounts, loadEntriesByPeriod, totalSide } from "@/lib/alya/data/jurnal";
import { getLabaRugi } from "@/lib/alya/data/labaRugi";
import { getNeraca } from "@/lib/alya/data/neraca";
import { referenceOf } from "@/lib/alya/checks/finding";
import { persen } from "@/lib/alya/format";
import { currentPeriod, isValidPeriod, previousPeriod } from "@/lib/alya/period";
import { isPersonal } from "@/lib/alya/privacy";
import {
  MAX_ENTRIES_SHOWN,
  MAX_FINDINGS_SHOWN,
  renderBukuBesar,
  renderChecks,
  renderComparison,
  renderEntries,
  renderLabaRugi,
  renderNeraca,
} from "@/lib/alya/render";
import type { AlyaActor, CheckKey, ToolOutput } from "@/lib/alya/types";

const MAX_CANDIDATES = 12;

// Input alat salah: dikirim balik ke AI supaya diperbaiki, tidak tampil ke user.
export class ToolInputError extends Error {}

const periodProp = (extra = "") => ({
  type: "string" as const,
  description: `Bulan, format YYYY-MM. KOSONGKAN kalau user tidak menyebut bulan.${extra}`,
});

export const ALYA_TOOLS: Anthropic.Tool[] = [
  {
    name: "laba_rugi",
    description: "Laba rugi satu bulan, sama dengan halaman Laba Rugi POS.",
    input_schema: { type: "object", properties: { periode: periodProp() } },
  },
  {
    name: "bandingkan_bulan",
    description: "Bandingkan laba rugi dua bulan beserta akun yang paling memengaruhi laba.",
    input_schema: {
      type: "object",
      properties: {
        periode: periodProp(),
        pembanding: { type: "string", description: "Bulan pembanding YYYY-MM. Kosongkan untuk bulan sebelumnya." },
      },
    },
  },
  {
    name: "neraca",
    description: "Neraca saldo satu bulan, sama dengan halaman Neraca POS.",
    input_schema: { type: "object", properties: { periode: periodProp() } },
  },
  {
    name: "buku_besar",
    description: "Saldo awal, mutasi, dan saldo akhir SATU akun (kas, piutang, dll) dalam satu bulan.",
    input_schema: {
      type: "object",
      properties: { periode: periodProp(), akun: { type: "string", description: "Kode atau nama akun." } },
      required: ["akun"],
    },
  },
  {
    name: "isi_jurnal",
    description: "Cari dan tampilkan isi jurnal dalam satu bulan.",
    input_schema: {
      type: "object",
      properties: {
        periode: periodProp(),
        cari: { type: "string", description: "Opsional: nomor jurnal, invoice, SN, atau kata di keterangan." },
        kode_akun: { type: "string", description: "Opsional: hanya jurnal yang memakai kode akun ini." },
        tanggal: { type: "string", description: "Opsional: hanya tanggal ini, YYYY-MM-DD." },
      },
    },
  },
  {
    name: "cek_kesalahan",
    description:
      "Cek jurnal satu bulan: tidak_seimbang, dobel, salah_akun, belum_dijurnal (draft menunggu konfirmasi). Kosongkan jenis untuk semuanya.",
    input_schema: {
      type: "object",
      properties: {
        periode: periodProp(),
        jenis: { type: "array", items: { type: "string", enum: CHECK_KEYS } },
      },
    },
  },
];

type Input = Record<string, unknown>;

const text = (input: Input, key: string): string => (typeof input[key] === "string" ? (input[key] as string).trim() : "");

function parsePeriod(value: string, fallback: string): { period: string; defaulted: boolean } {
  if (!value) return { period: fallback, defaulted: true };
  if (!isValidPeriod(value)) throw new ToolInputError("Format bulan harus YYYY-MM.");
  if (value > currentPeriod()) throw new ToolInputError("Bulan itu belum berjalan, jadi datanya belum ada.");
  return { period: value, defaulted: false };
}

async function bukuBesar(actor: AlyaActor, input: Input, period: string, defaulted: boolean): Promise<ToolOutput> {
  const matches = findAccounts(await loadAccounts(), text(input, "akun"));
  if (matches.length === 0) throw new ToolInputError("Akun itu tidak ditemukan. Tanyakan kode atau nama akunnya ke user.");
  if (matches.length > 1) {
    const list = matches.slice(0, MAX_CANDIDATES).map((a) => `${a.code} ${a.name}`).join("; ");
    throw new ToolInputError(`Ada beberapa akun yang cocok, tanyakan ke user yang mana: ${list}`);
  }
  const data = await getBukuBesar(actor, matches[0].code, period);
  return { block: renderBukuBesar(data, period, defaulted), data };
}

async function isiJurnal(input: Input, period: string, defaulted: boolean): Promise<ToolOutput> {
  const query = text(input, "cari").toLowerCase();
  const account = text(input, "kode_akun");
  const date = text(input, "tanggal");
  const all = await loadEntriesByPeriod(period);
  // Yang bersifat pribadi dibuang SEBELUM pencarian, supaya pencarian nama
  // karyawan tidak membocorkan ada/tidaknya jurnal gaji orang itu.
  const open = all.filter((e) => !isPersonal(e));
  const matches = open
    .filter((e) => !query || [e.keterangan, e.ref, e.journal_no, e.source_id].some((v) => v?.toLowerCase().includes(query)))
    .filter((e) => !account || e.lines.some((l) => l.account_code === account))
    .filter((e) => !date || e.tanggal === date)
    .sort((a, b) => totalSide(b.lines, "DEBIT") - totalSide(a.lines, "DEBIT"));
  const shown = matches.slice(0, MAX_ENTRIES_SHOWN);
  return {
    block: renderEntries(shown, matches.length, all.length - open.length, period, defaulted),
    data: {
      jumlah: matches.length,
      ditampilkan: shown.map((e) => ({
        tanggal: e.tanggal,
        nomor: referenceOf(e),
        keterangan: e.keterangan,
        baris: e.lines,
      })),
    },
  };
}

export async function runTool(actor: AlyaActor, name: string, input: Input): Promise<ToolOutput> {
  const { period, defaulted } = parsePeriod(text(input, "periode"), currentPeriod());
  switch (name) {
    case "laba_rugi": {
      const data = await getLabaRugi(actor, period);
      return { block: renderLabaRugi(data, defaulted), data };
    }
    case "bandingkan_bulan": {
      const base = parsePeriod(text(input, "pembanding"), previousPeriod(period)).period;
      if (base === period) throw new ToolInputError("Kedua bulan sama. Pilih bulan pembanding yang berbeda.");
      const [now, before] = await Promise.all([getLabaRugi(actor, period), getLabaRugi(actor, base)]);
      const { ringkasan, drivers } = compareLabaRugi(now, before);
      return {
        block: renderComparison(now, before, defaulted),
        data: {
          periode: period,
          pembanding: base,
          ringkasan: ringkasan.map((r) => ({ ...r, persen: persen(r.persen) })),
          akun_paling_memengaruhi: drivers.slice(0, 5).map((d) => ({ ...d, persen: persen(d.persen) })),
        },
      };
    }
    case "neraca": {
      const data = await getNeraca(actor, period);
      return { block: renderNeraca(data, period, defaulted), data };
    }
    case "buku_besar":
      return bukuBesar(actor, input, period, defaulted);
    case "isi_jurnal":
      return isiJurnal(input, period, defaulted);
    case "cek_kesalahan": {
      const asked = Array.isArray(input.jenis) ? CHECK_KEYS.filter((k) => (input.jenis as unknown[]).includes(k)) : [];
      const keys: CheckKey[] = asked.length > 0 ? asked : CHECK_KEYS;
      const checks = await runChecks(actor, period, keys);
      return {
        block: renderChecks(checks, period, defaulted),
        data: checks.map((c) => ({ ...c, jumlah_temuan: c.temuan.length, temuan: c.temuan.slice(0, MAX_FINDINGS_SHOWN) })),
        incomplete: checks.some((c) => !c.selesai),
      };
    }
    default:
      throw new ToolInputError("Alat itu tidak ada.");
  }
}
