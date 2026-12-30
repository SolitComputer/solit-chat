// Penjaga angka: semua nominal & persen di tulisan AI harus ada di data yang
// diambil pada giliran ini. Kebenaran LABEL dijaga cara lain: tabel dibuat kode.
const NUMBER = /\d{1,3}(?:\.\d{3})+|\d+/g;
const RUPIAH = /rp\.?\s*-?\s*(\d{1,3}(?:\.\d{3})+|\d+)/gi;
const PERCENT = /(\d{1,3}(?:\.\d{3})+|\d+)(?:[.,](\d+))?\s*(?:%|persen\b)/gi;
const ROUNDED = /\b(?:ribu|ribuan|rb|juta|jutaan|jt|miliar|milyar|triliun)\b/i;
const TABLE = /^\s*\|.*\|\s*$/m;
const ALL_CLEAR = /\b(?:pembukuan|jurnal|laporan)\S*\s+(?:\S+\s+){0,3}(?:benar|aman|beres|bersih)\b/i;

const plain = (s: string) => String(Number(s.replace(/\./g, "")));
const isYear = (raw: string) => /^(?:19|20)\d{2}$/.test(raw);

function numbersIn(text: string): Set<string> {
  return new Set([...text.matchAll(NUMBER)].map((m) => plain(m[0])));
}
function percentsIn(text: string): Set<string> {
  return new Set([...text.matchAll(PERCENT)].map((m) => `${plain(m[1])},${(m[2] ?? "").replace(/0+$/, "")}`));
}

// null = lolos. Selain itu berisi alasan yang dikirim balik ke AI.
export function findNumberProblem(answer: string, source: string): string | null {
  if (TABLE.test(answer)) return "Jangan membuat tabel; tabel angka sudah dibuat sistem.";
  if (ROUNDED.test(answer)) return "Tulis nominal lengkap, jangan dibulatkan atau disingkat (ribu/juta/miliar).";
  if (ALL_CLEAR.test(answer)) return "Jangan menyimpulkan pembukuan benar atau aman; sebutkan saja apa yang sudah dicek.";

  const allowed = numbersIn(source);
  for (const m of answer.matchAll(RUPIAH)) {
    if (!allowed.has(plain(m[1]))) return `Nominal ${m[0].trim()} tidak ada di data yang diambil.`;
  }
  for (const m of answer.matchAll(NUMBER)) {
    if (Number(plain(m[0])) >= 1000 && !isYear(m[0]) && !allowed.has(plain(m[0]))) {
      return `Angka ${m[0]} tidak ada di data yang diambil.`;
    }
  }
  const allowedPercents = percentsIn(source);
  for (const p of percentsIn(answer)) {
    if (!allowedPercents.has(p)) return `Persentase ${p.replace(/,$/, "")}% tidak ada di data yang diambil.`;
  }
  return null;
}

// Angka di jawaban lama dihapus dari riwayat supaya AI tidak bisa memakainya lagi.
export function maskOldNumbers(text: string): string {
  return text
    .replace(PERCENT, "[angka lama]")
    .replace(/-?rp\.?\s*-?\s*[\d.]+/gi, "[angka lama]")
    .replace(/\d{1,3}(?:\.\d{3})+/g, "[angka lama]");
}
