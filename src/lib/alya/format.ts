// Format angka & tabel. Format rupiah sama dengan halaman Akuntansi POS.
export function rp(n: number): string {
  const v = Math.round(n);
  return `${v < 0 ? "-" : ""}Rp${Math.abs(v).toLocaleString("id-ID")}`;
}

export function persen(n: number | null): string {
  if (n === null) return "tidak bisa dihitung";
  return `${n.toLocaleString("id-ID", { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
}

// Teks bebas dari database: buang karakter yang bisa membentuk tabel, tag
// <pilihan>, atau format lain di chat.
export function cell(text: unknown, max = 90): string {
  const s = String(text ?? "").replace(/[|<>`*\r\n]+/g, " ").replace(/\s+/g, " ").trim();
  if (!s) return "-";
  return s.length > max ? `${s.slice(0, max - 1)}…` : s;
}

export function table(header: string[], rows: string[][]): string {
  return [
    `| ${header.join(" | ")} |`,
    `|${header.map(() => "---").join("|")}|`,
    ...rows.map((r) => `| ${r.join(" | ")} |`),
  ].join("\n");
}
