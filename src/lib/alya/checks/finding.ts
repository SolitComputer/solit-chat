import { cell } from "@/lib/alya/format";
import { isPersonal, PERSONAL_LABEL } from "@/lib/alya/privacy";
import type { Finding, JournalEntry } from "@/lib/alya/types";

type Referable = Pick<JournalEntry, "journal_no" | "ref" | "source_type" | "source_id">;

export function referenceOf(e: Referable): string {
  if (e.journal_no) return cell(e.journal_no, 40);
  const base = (e.source_id ?? "").split("__")[0];
  if (e.source_type === "TRANSACTION" && base) return cell(base, 40);
  if (base) return `${e.source_type} ${cell(base.slice(0, 8), 12)}`;
  return e.ref ? cell(e.ref, 40) : "Tanpa nomor";
}

// Untuk jurnal gaji/kasbon, nominal dan rinciannya tidak ikut.
export function toFinding(e: JournalEntry, nominal: number, alasan: string): Finding {
  const base = { tanggal: e.tanggal, referensi: referenceOf(e) };
  if (isPersonal(e)) return { ...base, nominal: null, alasan: `${PERSONAL_LABEL}. Buka jurnalnya di POS.` };
  return { ...base, nominal, alasan: `${alasan} (${cell(e.keterangan, 70)})` };
}

export function byLargest(a: Finding, b: Finding): number {
  return (b.nominal ?? -1) - (a.nominal ?? -1);
}
