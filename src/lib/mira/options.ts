// Parser blok <pilihan> dari pesan Mira → tombol quick reply.
// Pure function (tanpa import server) supaya aman dipakai di komponen client.
// Format per baris: "Teks" atau "Label tombol | teks yang dikirim".
export type MiraOption = { label: string; value: string };

export function parseMiraOptions(content: string): { text: string; options: MiraOption[] } {
  const match = content.match(/<pilihan>([\s\S]*?)<\/pilihan>/i);
  if (!match) return { text: content, options: [] };

  const lines = match[1]
    .split("\n")
    .map((line) => line.replace(/^([-•*]|\d+[.)])\s+/, "").trim())
    .filter(Boolean);
  // Default maks 4 tombol. Baris pertama "#maks N" (cuma ditulis kode server,
  // mis. daftar 12 divisi Mira) mengizinkan sampai 12 tombol.
  let cap = 4;
  const capLine = lines[0]?.match(/^#maks\s+(\d{1,2})$/i);
  if (capLine) {
    cap = Math.min(12, Math.max(1, Number(capLine[1])));
    lines.shift();
  }
  const options = lines
    .slice(0, cap)
    .map((line) => {
      const sep = line.indexOf("|");
      if (sep === -1) return { label: line, value: line };
      const label = line.slice(0, sep).trim();
      const value = line.slice(sep + 1).trim() || label;
      return { label, value };
    });

  return { text: content.replace(match[0], "").trim(), options };
}