import { toFinding } from "@/lib/alya/checks/finding";
import { totalSide } from "@/lib/alya/data/jurnal";
import { invalidPosData, posGet } from "@/lib/alya/data/posClient";
import type { AlyaActor, Finding, JournalEntry, JournalLine } from "@/lib/alya/types";

const LAPTOP_SALE = "410";
const ACCESSORY_SALE = "420";
const LAPTOP_COST = new Set(["440", "130"]);
const ACCESSORY_COST = new Set(["450", "170"]);
const KAS_UTAMA = "120";
const KAS_JOGJA = "121";
const CORRECTION = /REVERSAL|PEMBATALAN|KOREKSI|_OUT$/i;
const CORRECTION_TEXT = /retur|refund|batal|koreksi|balikin|pengembalian|penutup/i;

type SyncEntry = { id: string; sync_available?: boolean; sync_preview?: { lines: JournalLine[] } | null };
export type PosRecalculation = Map<string, JournalLine[]>;

// Hasil hitung ulang POS (dasar badge "Nominal Berubah" di Jurnal Umum).
export async function getPosRecalculation(
  actor: AlyaActor,
  period: string
): Promise<{ checkedIds: Set<string>; expected: PosRecalculation }> {
  const { data } = (await posGet(actor, "jurnal", { period, sort: "asc", sync: "1" })) as { data?: SyncEntry[] };
  if (!Array.isArray(data)) throw invalidPosData();
  const expected: PosRecalculation = new Map();
  for (const e of data) if (e.sync_available && e.sync_preview) expected.set(e.id, e.sync_preview.lines);
  return { checkedIds: new Set(data.map((e) => e.id)), expected };
}

const accountKeys = (lines: JournalLine[]) =>
  new Set(lines.filter((l) => Number(l.nominal) > 0).map((l) => `${l.side === "DEBIT" ? "debit" : "kredit"} ${l.account_code}`));

// Hanya kalau akunnya TERTUKAR. Baris yang sekadar kurang/lebih bukan salah akun.
function recalculationReason(e: JournalEntry, expected: JournalLine[] | undefined): string | null {
  if (!expected) return null;
  const actual = accountKeys(e.lines);
  const wanted = accountKeys(expected);
  const extra = [...actual].filter((k) => !wanted.has(k));
  const missing = [...wanted].filter((k) => !actual.has(k));
  if (extra.length === 0 || missing.length === 0) return null;
  const edited = e.is_edited ? " Jurnal ini pernah diedit manual." : "";
  return `tercatat di ${extra.join(", ")}, menurut aturan POS seharusnya ${missing.join(", ")}.${edited}`;
}

function reversedSideReason(e: JournalEntry): string | null {
  if (e.is_closing || CORRECTION.test(`${e.source_category ?? ""}`) || (e.source_id ?? "").includes("__REVERSAL")) return null;
  if (CORRECTION_TEXT.test(e.keterangan)) return null;
  for (const l of e.lines) {
    const code = Number(l.account_code);
    if (l.nominal <= 0 || !Number.isFinite(code) || l.account_code.length !== 3) continue;
    if (code >= 400 && code <= 439 && l.side === "DEBIT") return `akun pendapatan ${l.account_code} ada di debit.`;
    if (code >= 440 && code <= 599 && l.side === "KREDIT") return `akun biaya ${l.account_code} ada di kredit.`;
  }
  return null;
}

function costPairReason(e: JournalEntry): string | null {
  const has = (codes: Set<string>) => e.lines.some((l) => l.nominal > 0 && codes.has(l.account_code));
  const laptop = has(new Set([LAPTOP_SALE]));
  const accessory = has(new Set([ACCESSORY_SALE]));
  if (laptop && !accessory && has(ACCESSORY_COST) && !has(LAPTOP_COST)) return "penjualan laptop memakai akun modal aksesoris.";
  if (accessory && !laptop && has(LAPTOP_COST) && !has(ACCESSORY_COST)) return "penjualan aksesoris memakai akun modal laptop.";
  return null;
}

// Hanya penjualan & service: di cashflow, lokasi kas memang boleh beda dari cabang.
function branchCashReason(e: JournalEntry): string | null {
  if (e.source_type !== "TRANSACTION" && e.source_type !== "SERVICE") return null;
  const uses = (code: string) => e.lines.some((l) => l.nominal > 0 && l.account_code === code);
  if (e.branch === "JOGJA" && uses(KAS_UTAMA)) return "transaksi Cabang Jogja memakai Kas Cash Utama (120).";
  if (e.branch === "UTAMA" && uses(KAS_JOGJA)) return "transaksi Utama memakai Kas Cash Jogja (121).";
  return null;
}

export function findWrongAccounts(entries: JournalEntry[], expected: PosRecalculation): Finding[] {
  const findings: Finding[] = [];
  for (const e of entries) {
    const reasons = [
      recalculationReason(e, expected.get(e.id)),
      reversedSideReason(e),
      costPairReason(e),
      branchCashReason(e),
    ].filter((r): r is string => r !== null);
    if (reasons.length === 0) continue;
    findings.push(toFinding(e, totalSide(e.lines, "DEBIT"), `Dugaan, perlu dicek: ${reasons.join(" Juga, ")}`));
  }
  return findings;
}
