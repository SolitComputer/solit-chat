// Spesifikasi diagram alur (flowchart) Mira + validatornya. PURE (tanpa import server)
// supaya dipakai di server (route.ts: rem sebelum disimpan) DAN di client (MiraDiagram:
// cek ulang sebelum digambar). Pola sama dengan chart.ts.
// Otak hanya mengirim LANGKAH & PANAH — posisi dan gambarnya dihitung kode.
export const JENIS_LANGKAH = ["mulai", "proses", "keputusan", "selesai"] as const;
export type JenisLangkah = (typeof JENIS_LANGKAH)[number];
export type DiagramLangkah = { id: string; teks: string; jenis: JenisLangkah };
export type DiagramPanah = { dari: string; ke: string; label: string };
export type MiraDiagramSpec = {
  jenis: "diagram"; // pembeda dari grafik (batang/garis/pie) di metadata.chart
  judul: string;
  langkah: DiagramLangkah[];
  panah: DiagramPanah[];
};

export const DIAGRAM_MAX_LANGKAH = 20;
export const DIAGRAM_MAX_PANAH = 30;
export const DIAGRAM_MAX_TEKS = 60;
export const DIAGRAM_MAX_LABEL = 24;

export type DiagramValidation =
  | { ok: true; spec: MiraDiagramSpec }
  | { ok: false; alasan: string };

function rapikan(v: unknown): string {
  return String(v ?? "").replace(/\s+/g, " ").trim();
}

export function validateDiagramSpec(input: unknown): DiagramValidation {
  const gagal = (alasan: string): DiagramValidation => ({ ok: false, alasan });
  const x = (input ?? {}) as Record<string, unknown>;

  const judul = rapikan(x.judul).slice(0, 80);
  if (!judul) return gagal("judul kosong");

  if (!Array.isArray(x.langkah) || x.langkah.length < 2) return gagal("minimal 2 langkah");
  if (x.langkah.length > DIAGRAM_MAX_LANGKAH) {
    return gagal(`terlalu banyak langkah (${x.langkah.length}); maksimal ${DIAGRAM_MAX_LANGKAH}. Ringkas atau pecah jadi beberapa diagram`);
  }
  const langkah: DiagramLangkah[] = [];
  const ids = new Set<string>();
  for (const l of x.langkah as unknown[]) {
    const o = (l ?? {}) as Record<string, unknown>;
    const id = rapikan(o.id).slice(0, 20);
    const teks = rapikan(o.teks);
    const jenis = JENIS_LANGKAH.find((j) => j === o.jenis);
    if (!id || !teks) return gagal("ada langkah tanpa id atau teks");
    if (ids.has(id)) return gagal(`id langkah "${id}" dipakai dua kali`);
    if (!jenis) return gagal(`jenis langkah "${id}" harus mulai, proses, keputusan, atau selesai`);
    if (teks.length > DIAGRAM_MAX_TEKS) return gagal(`teks langkah "${id}" lebih dari ${DIAGRAM_MAX_TEKS} huruf, persingkat`);
    ids.add(id);
    langkah.push({ id, teks, jenis });
  }

  if (!Array.isArray(x.panah) || x.panah.length === 0) return gagal("panah kosong");
  if (x.panah.length > DIAGRAM_MAX_PANAH) return gagal(`terlalu banyak panah; maksimal ${DIAGRAM_MAX_PANAH}`);
  const panah: DiagramPanah[] = [];
  const pasangan = new Set<string>();
  for (const p of x.panah as unknown[]) {
    const o = (p ?? {}) as Record<string, unknown>;
    const dari = rapikan(o.dari).slice(0, 20);
    const ke = rapikan(o.ke).slice(0, 20);
    const label = rapikan(o.label);
    if (!ids.has(dari) || !ids.has(ke)) return gagal(`panah "${dari}" ke "${ke}" menunjuk langkah yang tidak ada`);
    if (dari === ke) return gagal(`panah di "${dari}" menunjuk dirinya sendiri`);
    if (label.length > DIAGRAM_MAX_LABEL) return gagal(`label panah "${dari}" ke "${ke}" lebih dari ${DIAGRAM_MAX_LABEL} huruf, persingkat`);
    const kunci = `${dari}\n${ke}`;
    if (pasangan.has(kunci)) return gagal(`ada dua panah dari "${dari}" ke "${ke}"; gabungkan jadi satu`);
    pasangan.add(kunci);
    panah.push({ dari, ke, label });
  }

  for (const l of langkah) {
    if (!panah.some((p) => p.dari === l.id || p.ke === l.id)) return gagal(`langkah "${l.id}" tidak tersambung panah`);
    if (l.jenis === "keputusan") {
      const cabang = panah.filter((p) => p.dari === l.id);
      if (cabang.length < 2) return gagal(`keputusan "${l.id}" harus punya minimal 2 cabang`);
      if (cabang.some((p) => !p.label)) return gagal(`setiap cabang keputusan "${l.id}" wajib punya label (mis. Ya / Tidak)`);
    }
  }
  return { ok: true, spec: { jenis: "diagram", judul, langkah, panah } };
}