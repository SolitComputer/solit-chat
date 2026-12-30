// Rincian gaji & kasbon per orang dibuang DI SINI, sebelum data sampai ke AI.
import type { JournalLine } from "@/lib/alya/types";

const PERSONAL_ACCOUNTS = new Set(["141", "142"]); // Kasbon, Cicilan karyawan
const PERSONAL_CATEGORIES = new Set(["KASBON", "CICILAN", "SALARY_SLIP"]);
const BUSINESS_SOURCES = new Set(["TRANSACTION", "SERVICE", "KEBUTUHAN", "RETURN"]);
const PERSONAL_WORDS = /\b(gaji|kasbon|cicilan|payroll|upah|lembur|thr|pensiun)\b/i;
// Total gabungan baru ditampilkan kalau pemiliknya cukup banyak.
const MIN_GROUP = 3;

export function isPersonal(e: {
  source_type: string;
  source_category: string | null;
  keterangan: string;
  lines: JournalLine[];
}): boolean {
  if (e.source_type === "SALARY" || PERSONAL_CATEGORIES.has(e.source_category ?? "")) return true;
  if (e.lines.some((l) => PERSONAL_ACCOUNTS.has(l.account_code))) return true;
  return !BUSINESS_SOURCES.has(e.source_type) && PERSONAL_WORDS.test(e.keterangan);
}

export function groupTotal(count: number, total: number): number | null {
  return count >= MIN_GROUP ? total : null;
}

export const PERSONAL_LABEL = "Gaji/kasbon (rincian per orang disembunyikan)";
