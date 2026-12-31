// Divisi pemohon pengajuan dana — label data di fund_requests.divisi.
// Isinya HARUS persis sama dengan CHECK constraint kolom fund_requests.divisi
// (huruf besar/kecil & spasi). Divisi ≠ "kategori" Mira (kategori = jenis
// pengeluaran, divisi = asal pemohon) — jangan dicampur.
// Pure module (tanpa import server) — aman dipakai di mana saja.

export const DIVISI = [
  "Penyedia Barang",
  "Marketing",
  "Sales",
  "Pengelola Barang",
  "Teknisi",
  "Customer Services",
  "Admin Barang",
  "Akuntansi",
  "Konten",
  "Dapur",
  "Pengantaran",
  "Pengeluaran Perusahaan Umum",
  "Programmer",
] as const;

export type Divisi = (typeof DIVISI)[number];

/** Validasi ketat: hanya nilai yang PERSIS ada di daftar. */
export function isDivisi(v: unknown): v is Divisi {
  return typeof v === "string" && (DIVISI as readonly string[]).includes(v);
}

function norm(s: string): string {
  return s
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

// Singkatan / sebutan umum → nama resmi. Sengaja TIDAK memasukkan kata yang
// ambigu (mis. "gudang" bisa Pengelola Barang atau Admin Barang, "admin" saja)
// — yang ambigu ditanya ulang.
const ALIAS: Record<string, Divisi> = {
  cs: "Customer Services",
  "customer service": "Customer Services",
  "costumer service": "Customer Services",
  "costumer services": "Customer Services",
  "custumer service": "Customer Services",
  "layanan pelanggan": "Customer Services",
  teknik: "Teknisi",
  tehnisi: "Teknisi",
  tekhnisi: "Teknisi",
  technician: "Teknisi",
  mkt: "Marketing",
  pemasaran: "Marketing",
  sale: "Sales",
  penjualan: "Sales",
  content: "Konten",
  "content creator": "Konten",
  kreator: "Konten",
  "konten kreator": "Konten",
  kitchen: "Dapur",
  kurir: "Pengantaran",
  delivery: "Pengantaran",
  pengiriman: "Pengantaran",
  driver: "Pengantaran",
  akunting: "Akuntansi",
  accounting: "Akuntansi",
  keuangan: "Akuntansi",
  finance: "Akuntansi",
  pengadaan: "Penyedia Barang",
  "pengeluaran umum": "Pengeluaran Perusahaan Umum",
  umum: "Pengeluaran Perusahaan Umum",
  ppu: "Pengeluaran Perusahaan Umum",
  programer: "Programmer",
  developer: "Programmer",
  it: "Programmer",
};

const OFFICIAL = new Map<string, Divisi>(DIVISI.map((d) => [norm(d), d]));
const FILLER = /^(divisi|dari|bagian|tim|team|saya|aku|di|ke|anak|orang)\s+/;

function hasWord(hay: string, needle: string): boolean {
  return (" " + hay + " ").includes(" " + needle + " ");
}

/**
 * Cocokkan jawaban user (tombol / ketik manual, mis. "cs", "teknisi",
 * "dari divisi marketing") ke nama resmi. null = tidak cocok / ambigu.
 */
export function matchDivisi(input: unknown): Divisi | null {
  if (typeof input !== "string") return null;
  let n = norm(input.slice(0, 80));
  if (!n) return null;
  for (let i = 0; i < 4 && FILLER.test(n); i++) n = n.replace(FILLER, "");
  const exact = OFFICIAL.get(n) ?? ALIAS[n];
  if (exact) return exact;
  // Disebut di tengah kalimat → harus tepat SATU divisi yang kena.
  const hits = new Set<Divisi>();
  OFFICIAL.forEach((d, key) => {
    if (hasWord(n, key)) hits.add(d);
  });
  for (const [key, d] of Object.entries(ALIAS)) {
    if (hasWord(n, key)) hits.add(d);
  }
  return hits.size === 1 ? Array.from(hits)[0] : null;
}

/**
 * Divisi yang DISEBUT EKSPLISIT di pesan pengajuan ("... divisi teknisi",
 * "bagian cs"). Cuma baca kata setelah "divisi/bagian/tim" supaya isi keperluan
 * ("buat teknisi") tidak salah dianggap divisi.
 */
export function detectDivisiDisebut(text: unknown): Divisi | null {
  if (typeof text !== "string") return null;
  const n = norm(text.slice(0, 1000));
  const re = /\b(?:divisi|bagian|tim)\s+([a-z0-9 ]+)/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(n))) {
    const words = m[1].split(" ").filter(Boolean).slice(0, 4);
    for (let k = words.length; k >= 1; k--) {
      const cand = words.slice(0, k).join(" ");
      const hit = OFFICIAL.get(cand) ?? ALIAS[cand];
      if (hit) return hit;
    }
  }
  return null;
}

// Rekomendasi divisi dari konteks pengajuan (kategori + keperluan). Urutan
// aturan = prioritas; hasil diambil maksimal 3 divisi unik.
const REKOMENDASI: Array<{ re: RegExp; divisi: Divisi[] }> = [
  { re: /\b(spare ?part|sparepart|onderdil|suku cadang|komponen)/, divisi: ["Pengelola Barang", "Admin Barang", "Teknisi"] },
  { re: /\b(ads|iklan|advertis\w*|boost\w*|endorse\w*)\b/, divisi: ["Konten", "Marketing"] },
   { re: /\b(domain|hosting|vps|server|ssl|website|software|coding|programmer)\b/, divisi: ["Programmer", "Pengeluaran Perusahaan Umum"] },
  { re: /\b(makan\w*|konsumsi|dapur|sayur\w*|beras|bumbu|lauk|galon|elpiji|lpg|minum\w*|snack|jajan)\b/, divisi: ["Dapur", "Pengeluaran Perusahaan Umum"] },
  { re: /\b(bensin|bbm|pertalite|pertamax|solar|ongkir|ongkos kirim|kurir|ekspedisi|antar\w*|kirim\w*|parkir|tol)\b/, divisi: ["Pengantaran", "Sales"] },
  { re: /\b(listrik|pln|token|air|pdam|internet|wifi|indihome|sewa|kontrakan|iuran|kebersihan|keamanan|sampah|pajak|pbb)\b/, divisi: ["Pengeluaran Perusahaan Umum", "Akuntansi"] },
  { re: /\b(konten|content|foto\w*|video\w*|shooting|syuting|editing|edit|desain|design|canva|capcut|talent)\b/, divisi: ["Konten", "Marketing"] },
  { re: /\b(service|servis|perbaikan|reparasi|solder|obeng|tools?|perkakas|teknisi)\b/, divisi: ["Teknisi", "Pengelola Barang"] },
  { re: /\b(stok|stock|restock|kulakan|supplier|pembelian barang|belanja barang|barang dagang\w*)\b/, divisi: ["Penyedia Barang", "Pengelola Barang", "Admin Barang"] },
  { re: /\b(atk|kertas|tinta|toner|printer|map|nota|label|lakban|alat tulis)\b/, divisi: ["Admin Barang", "Akuntansi", "Pengeluaran Perusahaan Umum"] },
  { re: /\b(pelanggan|customer|komplain|garansi|retur|refund|cs)\b/, divisi: ["Customer Services", "Teknisi"] },
  { re: /\b(brosur|banner|spanduk|baliho|promo\w*|event|pameran|marketing)\b/, divisi: ["Marketing", "Konten"] },
  { re: /\b(sales|kunjungan|visit|canvas\w*|komisi|prospek)\b/, divisi: ["Sales", "Marketing"] },
  { re: /\b(bank|transfer|admin bank|akuntan\w*|pembukuan|audit)\b/, divisi: ["Akuntansi", "Pengeluaran Perusahaan Umum"] },
];

export function rekomendasiDivisi(konteks: string): Divisi[] {
  const n = norm(konteks.slice(0, 1000));
  const out: Divisi[] = [];
  for (const r of REKOMENDASI) {
    if (!r.re.test(n)) continue;
    for (const d of r.divisi) if (!out.includes(d)) out.push(d);
    if (out.length >= 3) break;
  }
  return out.slice(0, 3);
}

/** Blok <pilihan>: 2–3 rekomendasi + "Divisi lain". Tanpa rekomendasi → semua divisi. */
export function pilihanDivisi(rekomendasi: Divisi[]): string {
  if (rekomendasi.length === 0) return pilihanSemuaDivisi();
  return "<pilihan>\n" + rekomendasi.join("\n") + "\nDivisi lain\n</pilihan>";
}

/** Blok <pilihan> berisi SEMUA 12 divisi ("#maks 12" = izin lebih dari 4 tombol). */
export function pilihanSemuaDivisi(): string {
  return `<pilihan>\n#maks ${DIVISI.length}\n` + DIVISI.join("\n") + "\n</pilihan>";
}

/** Jawaban tombol "Divisi lain" (atau "lainnya"). */
export function mintaSemuaDivisi(text: string): boolean {
  const n = norm(text);
  return n === "divisi lain" || n === "lainnya" || n === "divisi lainnya" || n === "lain" || n === "semua divisi";
}

/** Baris label "Divisi: ..." (kosong kalau tidak valid). */
export function barisDivisi(divisi: unknown, prefix = "\n"): string {
  return isDivisi(divisi) ? `${prefix}Divisi: ${divisi}` : "";
}
