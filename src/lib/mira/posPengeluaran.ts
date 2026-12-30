// src/lib/mira/posPengeluaran.ts  (salinan PERSIS dari solit-pos/src/lib/posPengeluaran.ts — kalau daftar berubah, ubah dua-duanya)
// Pengelompokan UANG KELUAR: Kelompok (Operasional / Perbelanjaan) + Pos.
// - Operasional → pos = divisi yang memakai uangnya.
// - Perbelanjaan → pos = jenis belanja.
// Kode di sini HARUS sama persis dengan CHECK constraint di database
// (cashflow_entries & fund_requests). Pure module — aman dipakai server & client.

export const KELOMPOK_PENGELUARAN = {
  OPERASIONAL: "Operasional",
  PERBELANJAAN: "Perbelanjaan",
  NON_BISNIS: "Non-Bisnis", // ⬅️ BARU: pengeluaran yang tidak memberi keuntungan ke Solit (pribadi/sosial)
} as const;
export type KelompokPengeluaran = keyof typeof KELOMPOK_PENGELUARAN;

// Khusus Pengajuan Dana: saat diajukan, kategorinya belum ada. Pengajuan kasbon/
// hutang/piutang ditandai NON_BIAYA (tanpa pos). Tidak pernah ditulis ke cashflow_entries.
export const KELOMPOK_NON_BIAYA = "NON_BIAYA" as const;
export const KELOMPOK_NON_BIAYA_LABEL = "Bukan Biaya (Kasbon / Hutang / Piutang)";
export type KelompokPengajuan = KelompokPengeluaran | typeof KELOMPOK_NON_BIAYA;

// Akuntansi & CS memang tidak punya pengeluaran operasional sendiri.
// Pengantaran & Penyedia Barang → masuk Sales.
export const POS_OPERASIONAL = {
  ADMIN_BARANG: "Admin Barang",
  PENGELOLA_TEKNISI: "Pengelola Barang & Teknisi",
  PROGRAMMER: "Programmer",
  MARKETING: "Marketing",
  KONTEN_KREATOR: "Konten Kreator",
  SALES: "Sales",
  MASAK: "Masak",
  PENGELUARAN_UMUM: "Pengeluaran Umum",
  BUKAN_BIAYA: "Bukan Biaya (Kasbon / Hutang / Piutang)", // ⬅️ BARU: uang keluar yang akan kembali / bukan beban
} as const;

export const POS_PERBELANJAAN = {
  STOK_BARANG_DAGANG: "Belanja Stok Barang Dagang",
  AKSESORIS_DAGANG: "Aksesoris Dagang",
  SPAREPART_STOK: "Sparepart Stok Barang Dagang",
  SPAREPART_SERVICE_CUSTOMER: "Sparepart & Modal Service Customer",
  ASET_TETAP: "Aset Tetap",
} as const;

// ⬅️ BARU: Non-Bisnis — di-ACC CEO tapi tidak ada keuntungannya untuk Solit.
export const POS_NON_BISNIS = {
  PRIBADI: "Pribadi", // keperluan pribadi owner/karyawan yang tidak dikembalikan
  SOSIAL: "Sosial / Bantuan", // sumbangan, donasi, santunan, bantuan ke pihak luar
} as const;

export type PosOperasional = keyof typeof POS_OPERASIONAL;
export type PosPerbelanjaan = keyof typeof POS_PERBELANJAAN;
export type PosNonBisnis = keyof typeof POS_NON_BISNIS;
export type PosPengeluaran = PosOperasional | PosPerbelanjaan | PosNonBisnis;

export const POS_BY_KELOMPOK: Record<KelompokPengeluaran, Readonly<Record<string, string>>> = {
  OPERASIONAL: POS_OPERASIONAL,
  PERBELANJAAN: POS_PERBELANJAAN,
  NON_BISNIS: POS_NON_BISNIS,
};

// Semua uang keluar WAJIB punya Kelompok + Pos — termasuk kasbon, cicilan, hutang,
// piutang, barang dalam perjalanan, dll. (Kasbon/Cicilan/Hutang/Piutang → Operasional · Bukan Biaya.)
// Daftar pengecualian sengaja dikosongkan; kalau suatu saat ada kategori yang mau
// dikecualikan lagi, tambahkan kodenya di sini.
export const NON_BIAYA_CATEGORIES: readonly string[] = [];

export function isNonBiayaCategory(category: string | null | undefined): boolean {
  return !!category && NON_BIAYA_CATEGORIES.includes(category);
}

/** true = baris ini wajib punya Kelompok + Pos (uang keluar & kategori biaya). */
export function needsPos(direction: string | null | undefined, category: string | null | undefined): boolean {
  return direction === "OUT" && !!category && !isNonBiayaCategory(category);
}

export function isKelompok(v: unknown): v is KelompokPengeluaran {
  return v === "OPERASIONAL" || v === "PERBELANJAAN" || v === "NON_BISNIS";
}

export function isKelompokPengajuan(v: unknown): v is KelompokPengajuan {
  return isKelompok(v) || v === KELOMPOK_NON_BIAYA;
}

/** Pos valid DAN cocok dengan kelompoknya. */
export function isPosOf(kelompok: KelompokPengeluaran, pos: unknown): pos is PosPengeluaran {
  return typeof pos === "string" && Object.prototype.hasOwnProperty.call(POS_BY_KELOMPOK[kelompok], pos);
}

/** Label siap tampil, mis. "Operasional · Marketing". null kalau kosong/tidak valid. */
export function posLabel(kelompok: unknown, pos: unknown): string | null {
  if (kelompok === KELOMPOK_NON_BIAYA) return "Bukan Biaya";
  if (!isKelompok(kelompok) || !isPosOf(kelompok, pos)) return null;
  return `${KELOMPOK_PENGELUARAN[kelompok]} · ${POS_BY_KELOMPOK[kelompok][pos]}`;
}

export type PosParseResult =
  | { ok: true; kelompok: KelompokPengajuan | null; pos: PosPengeluaran | null }
  | { ok: false; message: string };

/**
 * Validasi input Kelompok + Pos dari body request.
 * - required=true  → keduanya wajib (kecuali NON_BIAYA kalau allowNonBiaya).
 * - required=false → boleh kosong dua-duanya; kalau diisi tetap divalidasi ketat.
 */
export function parsePosInput(
  kelompok: unknown,
  pos: unknown,
  opts: { required: boolean; allowNonBiaya?: boolean }
): PosParseResult {
  const k = typeof kelompok === "string" && kelompok.trim() ? kelompok.trim() : null;
  const p = typeof pos === "string" && pos.trim() ? pos.trim() : null;
  if (!k && !p) {
    return opts.required
      ? { ok: false, message: "Pilih Kelompok & Pos pengeluaran dulu" }
      : { ok: true, kelompok: null, pos: null };
  }
  if (k === KELOMPOK_NON_BIAYA) {
    if (!opts.allowNonBiaya) return { ok: false, message: "Kelompok pengeluaran tidak valid" };
    return { ok: true, kelompok: KELOMPOK_NON_BIAYA, pos: null };
  }
  if (!isKelompok(k)) return { ok: false, message: "Kelompok pengeluaran tidak valid" };
  if (!isPosOf(k, p)) return { ok: false, message: "Pilih Pos pengeluaran yang sesuai kelompoknya" };
  return { ok: true, kelompok: k, pos: p };
}