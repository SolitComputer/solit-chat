// Spesifikasi grafik Mira + validatornya. PURE (tanpa import server) supaya bisa
// dipakai di server (route.ts: rem sebelum disimpan) DAN di client (MiraChart:
// cek ulang sebelum digambar, jaga-jaga metadata rusak).
export type MiraChartJenis = "batang" | "garis" | "pie";
export type MiraChartSatuan = "rupiah" | "angka" | "persen";
export type MiraChartSeri = { nama: string; nilai: number[] };
export type MiraChartSpec = {
  jenis: MiraChartJenis;
  judul: string;
  label: string[];
  seri: MiraChartSeri[];
  satuan: MiraChartSatuan;
};

export const CHART_MAX_TITIK = 24;
export const CHART_MAX_SERI = 2;
export const CHART_MAX_IRISAN_PIE = 8;

const JENIS: MiraChartJenis[] = ["batang", "garis", "pie"];
const SATUAN: MiraChartSatuan[] = ["rupiah", "angka", "persen"];

export type ChartValidation =
  | { ok: true; spec: MiraChartSpec }
  | { ok: false; alasan: string };

function cleanText(v: unknown, max: number): string {
  return String(v ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

export function validateChartSpec(input: unknown): ChartValidation {
  const x = (input ?? {}) as Record<string, unknown>;

  const jenis = String(x.jenis ?? "") as MiraChartJenis;
  if (!JENIS.includes(jenis)) return { ok: false, alasan: "jenis harus batang, garis, atau pie" };

  const satuan = String(x.satuan ?? "") as MiraChartSatuan;
  if (!SATUAN.includes(satuan)) return { ok: false, alasan: "satuan harus rupiah, angka, atau persen" };

  const judul = cleanText(x.judul, 80);
  if (!judul) return { ok: false, alasan: "judul kosong" };

  if (!Array.isArray(x.label) || x.label.length === 0) {
    return { ok: false, alasan: "label kosong" };
  }
  const label = x.label.map((l) => cleanText(l, 30));
  if (label.some((l) => !l)) return { ok: false, alasan: "ada label yang kosong" };
  const maxTitik = jenis === "pie" ? CHART_MAX_IRISAN_PIE : CHART_MAX_TITIK;
  if (label.length > maxTitik) {
    return { ok: false, alasan: `terlalu banyak titik (${label.length}); maksimal ${maxTitik} untuk ${jenis}` };
  }

  if (!Array.isArray(x.seri) || x.seri.length === 0) return { ok: false, alasan: "seri kosong" };
  const maxSeri = jenis === "pie" ? 1 : CHART_MAX_SERI;
  if (x.seri.length > maxSeri) {
    return { ok: false, alasan: `maksimal ${maxSeri} seri untuk ${jenis}` };
  }

  const seri: MiraChartSeri[] = [];
  for (const s of x.seri as unknown[]) {
    const so = (s ?? {}) as Record<string, unknown>;
    const nama = cleanText(so.nama, 40) || "Nilai";
    if (!Array.isArray(so.nilai)) return { ok: false, alasan: `nilai seri "${nama}" bukan daftar angka` };
    if (so.nilai.length !== label.length) {
      return {
        ok: false,
        alasan: `jumlah nilai seri "${nama}" (${so.nilai.length}) tidak sama dengan jumlah label (${label.length})`,
      };
    }
    const nilai = so.nilai.map((n) => (typeof n === "number" ? n : Number(n)));
    if (nilai.some((n) => !Number.isFinite(n))) {
      return { ok: false, alasan: `ada nilai bukan angka di seri "${nama}"` };
    }
    if (jenis === "pie" && nilai.some((n) => n < 0)) {
      return { ok: false, alasan: "pie tidak bisa berisi nilai negatif — pakai batang" };
    }
    seri.push({ nama, nilai });
  }
  if (jenis === "pie" && seri[0].nilai.every((n) => n === 0)) {
    return { ok: false, alasan: "semua nilai pie nol" };
  }

  return { ok: true, spec: { jenis, judul, label, seri, satuan } };
}