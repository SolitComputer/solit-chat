export type AlyaActor = { id: string; role: string; roles: string[] };

export type AlyaMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  metadata: Record<string, unknown> | null;
  created_at: string;
};

export type JournalSide = "DEBIT" | "KREDIT";
export type JournalLine = { account_code: string; side: JournalSide; nominal: number };
export type JournalEntry = {
  id: string;
  period: string;
  tanggal: string;
  keterangan: string;
  ref: string | null;
  journal_no: string | null;
  source_type: string;
  source_id: string | null;
  source_category: string | null;
  branch: string | null;
  is_closing: boolean;
  is_edited: boolean;
  lines: JournalLine[];
};

export type Account = { code: string; name: string; type: string };

export type LabaRugiRow = { code: string; name: string; nominal: number };
export type LabaRugiSection = { rows: LabaRugiRow[]; total: number };
export type LabaRugi = {
  period: string;
  pendapatan: LabaRugiSection;
  modal_keluar: LabaRugiSection;
  operasional: LabaRugiSection;
  luar_operasional: LabaRugiSection;
  laba_ditahan: LabaRugiSection;
  laba_operasional: number;
  total_laba: number;
};

export type NeracaRow = { code: string; name: string; debit: number; kredit: number; is_abnormal: boolean };
export type Neraca = {
  rows: NeracaRow[];
  totals: { debit: number; kredit: number; balanced: boolean; selisih: number };
};

export type BukuBesar = {
  account: { code: string; name: string };
  saldo_awal: number;
  debit: number;
  kredit: number;
  saldo_akhir: number;
  // null = sudah cocok dengan Neraca; berisi alasan kalau belum bisa dicocokkan.
  belum_dicocokkan: string | null;
};

export type CheckKey = "tidak_seimbang" | "belum_dijurnal" | "dobel" | "salah_akun";

export type Finding = {
  tanggal: string;
  referensi: string;
  nominal: number | null; // null = sengaja disembunyikan (data per orang)
  alasan: string;
  umur_hari?: number;
  perlu_dicek?: boolean;
};

export type CheckResult = {
  key: CheckKey;
  judul: string;
  selesai: boolean;
  alasan_belum_selesai: string[];
  peringatan: string[]; // tampil di bagian PALING ATAS hasil cek
  yang_dicek: string;
  temuan: Finding[];
  catatan: string[];
};

// Hasil satu alat: `block` = teks/tabel buatan KODE yang tampil ke user,
// `data` = angka yang sama untuk bahan penjelasan AI.
export type ToolOutput = {
  block: string;
  data: unknown;
  incomplete?: boolean; // ada pengecekan yang belum selesai
};
