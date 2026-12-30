import { rp } from "@/lib/alya/format";
import { totalSide } from "@/lib/alya/data/jurnal";
import { toFinding } from "@/lib/alya/checks/finding";
import type { Finding, JournalEntry } from "@/lib/alya/types";

export function findUnbalanced(entries: JournalEntry[]): Finding[] {
  const findings: Finding[] = [];
  for (const e of entries) {
    if (e.lines.length === 0) {
      findings.push(toFinding(e, 0, "Jurnal tidak punya baris debit maupun kredit."));
      continue;
    }
    const debit = totalSide(e.lines, "DEBIT");
    const kredit = totalSide(e.lines, "KREDIT");
    if (Math.abs(debit - kredit) < 1) continue;
    findings.push(
      toFinding(e, Math.max(debit, kredit), `Debit ${rp(debit)}, kredit ${rp(kredit)}, selisih ${rp(Math.abs(debit - kredit))}.`)
    );
  }
  return findings;
}
