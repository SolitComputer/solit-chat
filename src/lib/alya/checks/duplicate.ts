import { referenceOf, toFinding } from "@/lib/alya/checks/finding";
import { totalSide } from "@/lib/alya/data/jurnal";
import { daysBetween } from "@/lib/alya/period";
import type { Finding, JournalEntry } from "@/lib/alya/types";

export const DUPLICATE_WINDOW_DAYS = 3;
const MIN_TEXT_LENGTH = 5;

const normalize = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();

function isExcluded(e: JournalEntry): boolean {
  return (
    e.is_closing ||
    (e.source_id ?? "").includes("__REVERSAL") ||
    /PEMBATALAN|REVERSAL|KOREKSI/i.test(e.source_category ?? "") ||
    totalSide(e.lines, "DEBIT") <= 0
  );
}

function linesSignature(e: JournalEntry): string {
  const sums = new Map<string, number>();
  for (const l of e.lines) {
    if (l.nominal <= 0) continue;
    const key = `${l.side}:${l.account_code}`;
    sums.set(key, (sums.get(key) ?? 0) + Math.round(l.nominal));
  }
  return [...sums].map(([k, v]) => `${k}:${v}`).sort().join("|");
}

function invoiceOf(e: JournalEntry): string | null {
  if (e.source_type === "TRANSACTION" && e.source_id) return normalize(e.source_id.split("__")[0]);
  return e.ref ? normalize(e.ref) : null;
}

// Kandidat SN: gabungan huruf + angka, minimal 7 karakter.
function serialsOf(e: JournalEntry): Set<string> {
  const tokens = e.keterangan.toUpperCase().match(/[A-Z0-9]{7,}/g) ?? [];
  return new Set(tokens.filter((t) => /[A-Z]/.test(t) && /\d/.test(t)));
}

function matchReason(a: JournalEntry, b: JournalEntry): string | null {
  // Dua sparepart sama di satu service tercatat per barang, jadi bukan dobel.
  if (a.source_id?.includes("__SPTOK_") && b.source_id?.includes("__SPTOK_")) return null;
  const invoice = invoiceOf(a);
  if (invoice && invoice === invoiceOf(b)) return "nomor invoice/referensinya sama";
  const serials = serialsOf(b);
  if ([...serialsOf(a)].some((s) => serials.has(s))) return "SN-nya sama";
  const text = normalize(a.keterangan);
  if (text.length >= MIN_TEXT_LENGTH && text === normalize(b.keterangan)) return "keterangannya sama";
  return null;
}

// `entries` boleh memuat hari di sekitar periode; yang dilaporkan hanya pasangan
// yang jurnal keduanya atau pertamanya ada di periode itu.
export function findDuplicates(entries: JournalEntry[], period: string): Finding[] {
  const groups = new Map<string, JournalEntry[]>();
  for (const e of entries) {
    if (isExcluded(e)) continue;
    const key = linesSignature(e);
    const list = groups.get(key);
    if (list) list.push(e);
    else groups.set(key, [e]);
  }

  const findings: Finding[] = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    list.sort((a, b) => a.tanggal.localeCompare(b.tanggal) || a.id.localeCompare(b.id));
    for (let i = 1; i < list.length; i++) {
      const current = list[i];
      for (let j = i - 1; j >= 0; j--) {
        const earlier = list[j];
        if (daysBetween(earlier.tanggal, current.tanggal) > DUPLICATE_WINDOW_DAYS) break;
        if (current.period !== period && earlier.period !== period) continue;
        const reason = matchReason(current, earlier);
        if (!reason) continue;
        findings.push(
          toFinding(
            current,
            totalSide(current.lines, "DEBIT"),
            `Dugaan, perlu dicek: akun dan nominalnya sama dengan ${referenceOf(earlier)}, dan ${reason}.`
          )
        );
        break;
      }
    }
  }
  return findings;
}
