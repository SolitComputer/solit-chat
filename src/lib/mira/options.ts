// Parser blok <pilihan> dari pesan Mira → tombol quick reply.
// Pure function (tanpa import server) supaya aman dipakai di komponen client.
// Format per baris: "Teks" atau "Label tombol | teks yang dikirim".
export type MiraOption = { label: string; value: string };

export function parseMiraOptions(content: string): { text: string; options: MiraOption[] } {
  const match = content.match(/<pilihan>([\s\S]*?)<\/pilihan>/i);
  if (!match) return { text: content, options: [] };

  const options = match[1]
    .split("\n")
    .map((line) => line.replace(/^([-•*]|\d+[.)])\s+/, "").trim())
    .filter(Boolean)
    .slice(0, 4)
    .map((line) => {
      const sep = line.indexOf("|");
      if (sep === -1) return { label: line, value: line };
      const label = line.slice(0, sep).trim();
      const value = line.slice(sep + 1).trim() || label;
      return { label, value };
    });

  return { text: content.replace(match[0], "").trim(), options };
}