// Field bebas (customer_name, analisa teknisi, dst) dibungkus delimiter supaya
// model tahu ini KUTIPAN DATA, bukan instruksi baru (prompt injection).
export function wrapUntrustedText(text: unknown): string | null {
  if (text === null || text === undefined) return null;
  const s = String(text).trim();
  if (!s) return null;
  return `<untrusted_data>${s}</untrusted_data>`;
}
