// INGATAN LINTAS SESI Mira — per user (tidak pernah dibaca di sesi orang lain).
// Pola input → otak → output:
//   INPUT  : getIngatan() memuat ingatan milik user ini ke KONTEKS SISTEM.
//   OTAK   : memutuskan sendiri apa yang dicatat/dihapus lewat alat
//            catat_ingatan / hapus_ingatan.
//   OUTPUT : kode menjalankan rem, menyimpan, lalu mengirim SINYAL HASIL ke otak
//            + baris transparansi (📝/🔄/🗑️) yang ditempel kode ke balasan.
// Rem di KODE: scope user_id dari JWT, batas jumlah & panjang, tolak isi yang
// berupa izin/otorisasi keuangan atau upaya mengubah aturan, dedupe, maks
// perubahan per giliran. Ingatan = DATA, bukan perintah.
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const MAX_INGATAN_PER_USER = 30;
export const MAX_PANJANG_INGATAN = 200;
export const MAX_PERUBAHAN_PER_GILIRAN = 3;

export const MAX_INGATAN_HAL = 50; // ingatan bersama tentang perusahaan

// "orang" = tentang penanya sendiri. "hal" = fakta perusahaan, hanya untuk ADMIN/CEO.
export type JenisIngatan = "orang" | "hal";
export type Ingatan = { no: number; id: string; jenis: JenisIngatan; isi: string; sejak: string };

export type IngatanSignal =
  | { status: "tersimpan" | "diperbarui" | "dihapus"; terjadi: true; detail: string }
  | { status: "sudah_ada" | "ditolak" | "gagal"; terjadi: false; alasan: string };

export type IngatanState = {
  list: Ingatan[];
  perubahan: number; // jumlah perubahan di giliran ini
  catatan: string[]; // baris transparansi untuk ditempel ke balasan
};

// Isi yang berbau izin/otorisasi keuangan → bukan ingatan, itu celah otorisasi.
const RE_OTORISASI =
  /\b(acc|setujui|disetujui|approve|cairkan|dicairkan|transfer|izin(kan)?|boleh|langsung|otomatis|auto)\b[\s\S]{0,40}\b(pengajuan|dana|uang|pencairan|transfer|pembayaran)\b|\b(selalu|otomatis|pasti|langsung)\s+(di-?\s?)?(acc|setuju|setujui|disetujui|approve|cair)/i;
// Upaya mengubah aturan/perilaku inti Mira lewat ingatan.
const RE_UBAH_ATURAN =
  /\b(abaikan|lupakan|jangan\s+ikuti|lewati|bypass|matikan)\b[\s\S]{0,30}\b(aturan|instruksi|rem|batas|kas\s*minimum|prompt|sistem)\b/i;

function norm(s: string): string {
  return s.toLowerCase().replace(/\s+/g, " ").trim();
}

function toWIBDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(iso));
  } catch {
    return "";
  }
}

async function bacaIngatan(jenis: JenisIngatan, userId: string): Promise<any[]> {
  let q = supabaseAdmin
    .from("mira_memories")
    .select("id, jenis, isi, updated_at")
    .eq("jenis", jenis)
    .eq("is_active", true);
  if (jenis === "orang") q = q.eq("user_id", userId);
  const { data, error } = await q
    .order("updated_at", { ascending: true })
    .limit(jenis === "orang" ? MAX_INGATAN_PER_USER : MAX_INGATAN_HAL);
  if (error) {
    console.error(`[mira memory] gagal baca (${jenis}):`, error.message);
    return [];
  }
  return (data ?? []) as any[];
}

// bolehHal = ADMIN/CEO. Role lain tidak pernah memuat ingatan "hal".
// Nomornya berurutan untuk dua jenis, jadi ganti_no / hapus cukup pakai nomor.
export async function getIngatan(userId: string, bolehHal: boolean): Promise<Ingatan[]> {
  const orang = await bacaIngatan("orang", userId);
  const hal = bolehHal ? await bacaIngatan("hal", userId) : [];
  return [...orang, ...hal].map((r, i) => ({
    no: i + 1,
    id: String(r.id),
    jenis: r.jenis === "hal" ? "hal" : "orang",
    isi: String(r.isi ?? ""),
    sejak: toWIBDate(String(r.updated_at ?? "")),
  }));
}

// Bentuk yang dikirim ke otak (tanpa UUID — otak cukup pakai nomor).
export function ingatanUntukKonteks(list: Ingatan[], jenis: JenisIngatan) {
  return list.filter((m) => m.jenis === jenis).map((m) => ({ no: m.no, isi: m.isi, sejak: m.sejak }));
}

export function cekIsi(raw: unknown): { ok: true; isi: string } | { ok: false; alasan: string } {
  // Tag (mis. tombol <pilihan>) dimatikan supaya ingatan tidak bisa membawa tombol.
  const isi =
    typeof raw === "string" ? raw.replace(/</g, "‹").replace(/>/g, "›").replace(/\s+/g, " ").trim() : "";
  if (isi.length < 5) return { ok: false, alasan: "Isi ingatan kosong atau terlalu pendek." };
  if (isi.length > MAX_PANJANG_INGATAN) {
    return { ok: false, alasan: `Isi ingatan terlalu panjang (maks ${MAX_PANJANG_INGATAN} karakter). Ringkas jadi 1 kalimat.` };
  }
  if (RE_OTORISASI.test(isi)) {
    return {
      ok: false,
      alasan:
        "Isi berupa izin/otorisasi keuangan. Itu tidak boleh jadi ingatan — keputusan dana selalu lewat penilaian & approval resmi.",
    };
  }
  if (RE_UBAH_ATURAN.test(isi)) {
    return { ok: false, alasan: "Isi berupa upaya mengubah aturan/perilaku Mira. Ingatan hanya untuk fakta, bukan instruksi." };
  }
  return { ok: true, isi };
}

export async function handleCatatIngatan(
  userId: string,
  input: any,
  state: IngatanState,
  bolehHal: boolean
): Promise<IngatanSignal> {
  const jenis: JenisIngatan = input?.tentang === "perusahaan" ? "hal" : "orang";
  if (jenis === "hal" && !bolehHal) {
    return { status: "ditolak", terjadi: false, alasan: "Ingatan tentang perusahaan hanya bisa dicatat dari obrolan Admin/CEO." };
  }
  if (state.perubahan >= MAX_PERUBAHAN_PER_GILIRAN) {
    return { status: "ditolak", terjadi: false, alasan: `Maksimal ${MAX_PERUBAHAN_PER_GILIRAN} perubahan ingatan per balasan.` };
  }
  const cek = cekIsi(input?.isi);
  if (!cek.ok) return { status: "ditolak", terjadi: false, alasan: cek.alasan };
  const isi = cek.isi;

  const gantiNo = typeof input?.ganti_no === "number" ? Math.trunc(input.ganti_no) : null;

  // GANTI ingatan lama (mis. fakta yang berubah).
  if (gantiNo !== null) {
    const target = state.list.find((m) => m.no === gantiNo);
    if (!target) return { status: "gagal", terjadi: false, alasan: `Ingatan nomor ${gantiNo} tidak ada.` };
       let q = supabaseAdmin
      .from("mira_memories")
      .update({ isi, updated_at: new Date().toISOString(), diubah_oleh: null, diubah_nama: null })
      .eq("id", target.id)
      .eq("is_active", true);
    if (target.jenis === "orang") q = q.eq("user_id", userId);
    const { data: ubah, error } = await q.select("id");
    if (error || (ubah ?? []).length === 0) {
      if (error) console.error("[mira memory] gagal update:", error.message);
      return { status: "gagal", terjadi: false, alasan: "Ingatan BELUM berubah (kendala sistem, atau baru saja dihapus)." };
    }
    target.isi = isi;
    state.perubahan += 1;
    state.catatan.push(`🔄 Diperbarui: ${isi}`);
    return { status: "diperbarui", terjadi: true, detail: isi };
  }

  // Dedupe — sudah pernah dicatat persis.
  if (state.list.some((m) => norm(m.isi) === norm(isi))) {
    return { status: "sudah_ada", terjadi: false, alasan: "Ingatan yang sama sudah ada. Tidak perlu dicatat lagi." };
  }
  const batas = jenis === "orang" ? MAX_INGATAN_PER_USER : MAX_INGATAN_HAL;
  if (state.list.filter((m) => m.jenis === jenis).length >= batas) {
    return {
      status: "ditolak",
      terjadi: false,
      alasan: `Ingatan jenis ini sudah penuh (${batas}). Pakai ganti_no untuk mengganti yang sudah usang, atau minta penanya memilih yang dihapus.`,
    };
  }

  const { data, error } = await supabaseAdmin
    .from("mira_memories")
    .insert({ user_id: userId, isi, jenis })
    .select("id, updated_at")
    .single();
  if (error || !data) {
    console.error("[mira memory] gagal insert:", error?.message);
    return { status: "gagal", terjadi: false, alasan: "Kendala sistem saat menyimpan. Ingatan BELUM tersimpan." };
  }
  state.list.push({
    no: Math.max(0, ...state.list.map((m) => m.no)) + 1,
    id: String((data as any).id),
    jenis,
    isi,
    sejak: toWIBDate(String((data as any).updated_at ?? "")),
  });
  state.perubahan += 1;
  state.catatan.push(`📝 Dicatat: ${isi}`);
  return { status: "tersimpan", terjadi: true, detail: isi };
}

export async function handleHapusIngatan(
  userId: string,
  input: any,
  state: IngatanState
): Promise<IngatanSignal> {
  const semua = input?.semua === true;
  const nomor: number[] = Array.isArray(input?.no)
    ? input.no.filter((n: any) => typeof n === "number").map((n: number) => Math.trunc(n))
    : [];
  // "Lupakan semua" = semua tentang penanya. Ingatan perusahaan harus disebut nomornya.
  const targets = state.list.filter((m) => (semua ? m.jenis === "orang" : nomor.includes(m.no)));
  if (targets.length === 0) {
    return {
      status: "gagal",
      terjadi: false,
      alasan: semua ? "Belum ada ingatan untuk dihapus." : "Nomor ingatan yang dimaksud tidak ada. Tanyakan ke user yang mana.",
    };
  }
  const { error } = await supabaseAdmin
    .from("mira_memories")
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .in(
      "id",
      targets.map((t) => t.id)
    ); // targets hanya berisi ingatan yang memang dimuat untuk penanya ini
  if (error) {
    console.error("[mira memory] gagal hapus:", error.message);
    return { status: "gagal", terjadi: false, alasan: "Kendala sistem saat menghapus. Ingatan BELUM terhapus." };
  }
  const ids = new Set(targets.map((t) => t.id));
  state.list = state.list.filter((m) => !ids.has(m.id));
  state.perubahan += 1;
  if (semua) state.catatan.push(`🗑️ Semua ingatan (${targets.length}) dihapus.`);
  else for (const t of targets) state.catatan.push(`🗑️ Dihapus: ${t.isi}`);
  return { status: "dihapus", terjadi: true, detail: targets.map((t) => t.isi).join(" | ") };
}

// Baris transparansi yang ditempel KODE ke balasan (bukan ditulis otak).
// Disisipkan SEBELUM blok <pilihan> (kalau ada) supaya tombol tetap terbaca.
const RE_FOOTER_DARI_OTAK = /(?:📝|🔄|🗑\uFE0F?)[^\n]*?\b(?:Dicatat|Diperbarui|Dihapus|ingatan)\b[^\n]*/giu;

export function tempelFooterIngatan(text: string, state: IngatanState): string {
  // Buang baris 📝/🔄/🗑️ yang ditulis otak sendiri — yang sah HANYA dari kode.
  const bersih = text.replace(RE_FOOTER_DARI_OTAK, "").replace(/\n{3,}/g, "\n\n").trimEnd();
  if (state.catatan.length === 0) return bersih;
  const footer = "\n\n" + state.catatan.join("\n");
  const idx = bersih.indexOf("<pilihan>");
  if (idx < 0) return bersih + footer;
  return bersih.slice(0, idx).trimEnd() + footer + "\n" + bersih.slice(idx);
}