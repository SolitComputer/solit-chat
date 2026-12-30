// src/lib/mira/kemampuan.ts
// Mira melaporkan KEMAMPUAN YANG BELUM DIA PUNYA ke Admin/CEO, lalu Admin/CEO memutuskan.
// Alur: penanya minta sesuatu yang Mira belum bisa → OTAK jujur & menawarkan lapor →
// penanya mau → OTAK panggil lapor_kemampuan → KODE menyimpan & mengabari Admin/CEO →
// SINYAL hasil nyata (berapa orang yang benar-benar dikabari) balik ke OTAK.
// Rem di KODE: penerima dikunci ADMIN/CEO aktif, laporan yang sama tidak dikirim ulang,
// ada batas laporan baru per orang per hari, dan teks dibersihkan supaya tidak bisa
// menyelipkan tombol/perintah ke chat Admin. Memutuskan = khusus ADMIN/CEO.
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { sendPushToUsers } from "@/lib/push";

export const MAX_LAPORAN_BARU_PER_HARI = 5;
const MAX_LAPORAN_DI_KONTEKS = 30;
const DAY_MS = 24 * 60 * 60 * 1000;
const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SELECT_LAPORAN =
  "id, judul, status, peminta, terkirim, catatan_admin, diputuskan_nama, created_at";

export const KEPUTUSAN_KEMAMPUAN = ["disetujui", "ditolak", "selesai"] as const;
type Keputusan = (typeof KEPUTUSAN_KEMAMPUAN)[number];
type StatusLaporan = "baru" | Keputusan;

type Aktor = { id: string; name: string };
type Peminta = { id: string; nama: string; waktu: string };
type Laporan = {
  id: string;
  judul: string;
  status: StatusLaporan;
  peminta: Peminta[];
  terkirim: number;
  catatan_admin: string | null;
  diputuskan_nama: string | null;
};
type Sinyal = Record<string, unknown>;

// Buang tanda yang dipakai tombol <pilihan>, tag, dan format — teks ini asalnya dari obrolan.
function bersihkan(v: unknown, maks: number): string {
  if (typeof v !== "string") return "";
  return v.replace(/[<>|`*_#[\]{}]/g, " ").replace(/\s+/g, " ").trim().slice(0, maks).trim();
}

function kunci(judul: string): string {
  return judul.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

function toLaporan(r: any): Laporan {
  return {
    id: String(r.id),
    judul: String(r.judul ?? ""),
    status: r.status as StatusLaporan,
    peminta: Array.isArray(r.peminta) ? (r.peminta as Peminta[]) : [],
    terkirim: Number(r.terkirim ?? 0),
    catatan_admin: r.catatan_admin ? String(r.catatan_admin) : null,
    diputuskan_nama: r.diputuskan_nama ? String(r.diputuskan_nama) : null,
  };
}

// Laporan yang masih relevan (yang "selesai" = kemampuannya sudah ada). null = gagal dibaca.
async function bacaLaporan(): Promise<Laporan[] | null> {
  const { data, error } = await supabaseAdmin
    .from("mira_lapor_kemampuan")
    .select(SELECT_LAPORAN)
    .neq("status", "selesai")
    .order("updated_at", { ascending: false })
    .limit(MAX_LAPORAN_DI_KONTEKS);
  if (error) {
    console.error("[mira kemampuan] gagal baca laporan:", error.message);
    return null;
  }
  return ((data ?? []) as any[]).map(toLaporan);
}

// Untuk KONTEKS SISTEM: supaya otak tahu apa yang sudah dilaporkan & keputusannya.
// Nama peminta & catatan hanya untuk ADMIN/CEO.
export async function laporanKemampuanUntukKonteks(
  userId: string,
  bolehPutuskan: boolean
): Promise<Sinyal[] | string> {
  const list = await bacaLaporan();
  if (list === null) return "data tidak tersedia";
  return list.map((l) => ({
    id: l.id,
    judul: l.judul,
    status: l.status,
    penanya_ini_sudah_minta: l.peminta.some((p) => p.id === userId),
    ...(bolehPutuskan
      ? {
          jumlah_peminta: l.peminta.length,
          peminta: l.peminta.map((p) => p.nama).slice(0, 10),
          catatan: l.catatan_admin,
          diputuskan_oleh: l.diputuskan_nama,
        }
      : {}),
  }));
}

async function idAdminCeo(kecuali: string): Promise<string[]> {
  const { data, error } = await supabaseAdmin
    .from("users")
    .select("id, role, roles")
    .eq("is_active", true);
  if (error) {
    console.error("[mira kemampuan] gagal ambil Admin/CEO:", error.message);
    return [];
  }
  return ((data ?? []) as any[])
    .filter((u) =>
      [u.role, ...(Array.isArray(u.roles) ? u.roles : [])].some((r) =>
        ["ADMIN", "CEO"].includes(String(r ?? "").toUpperCase())
      )
    )
    .map((u) => String(u.id))
    .filter((id) => id !== kecuali);
}

// Return jumlah orang yang pesannya BENAR-BENAR tersimpan.
async function kabariAdmin(
  pelapor: Aktor,
  laporanId: string,
  judul: string,
  kegunaan: string,
  contoh: string
): Promise<number> {
  const teks =
    `🧩 **Laporan Mira — ada kemampuan yang belum kupunya**\n\n` +
    `Kemampuan: **${judul}**\n` +
    `Diminta oleh: ${bersihkan(pelapor.name, 80)}\n` +
    (kegunaan ? `Kegunaan: ${kegunaan}\n` : "") +
    (contoh ? `Contoh permintaan: "${contoh}"\n` : "") +
    `\nMau ditambahkan? Keputusanmu aku catat.\n` +
    `<pilihan>\n` +
    `Tambahkan | Tambahkan kemampuan ini: ${judul}\n` +
    `Tidak perlu | Tidak perlu tambahkan kemampuan ini: ${judul}\n` +
    `</pilihan>`;
  const okIds: string[] = [];
  for (const uid of await idAdminCeo(pelapor.id)) {
    const { error } = await supabaseAdmin.from("ai_cfo_messages").insert({
      user_id: uid,
      role: "assistant",
      content: teks,
      metadata: { source: "lapor_kemampuan", laporan_kemampuan_id: laporanId },
    });
    if (error) console.error("[mira kemampuan] gagal kabari", uid, error.message);
    else okIds.push(uid);
  }
  if (okIds.length > 0) {
    sendPushToUsers(okIds, {
      title: "Mira",
      body: `Ada kemampuan yang belum kupunya: ${judul}`.slice(0, 180),
      data: { type: "mira_kemampuan" },
    }).catch(() => {});
  }
  return okIds.length;
}

async function catatTerkirim(id: string, terkirim: number): Promise<void> {
  const { error } = await supabaseAdmin
    .from("mira_lapor_kemampuan")
    .update({ terkirim, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) console.error("[mira kemampuan] gagal catat jumlah terkirim:", error.message);
}

const gagal = (alasan: string): Sinyal => ({ status: "gagal", dilaporkan: false, alasan });

// ---------- ALAT OTAK: lapor_kemampuan (semua pengguna Mira) ----------
export async function handleLaporKemampuan(user: Aktor, input: any): Promise<Sinyal> {
  const judul = bersihkan(input?.kemampuan, 80);
  const kegunaan = bersihkan(input?.kegunaan, 300);
  const contoh = bersihkan(input?.contoh_permintaan, 200);
  if (judul.length < 4) return gagal("Nama kemampuannya kosong. Isi dengan jelas, lalu coba lagi.");

  const list = await bacaLaporan();
  if (list === null) return gagal("Sistem gagal membaca daftar laporan, jadi laporannya belum tersimpan.");

  const idSama = typeof input?.laporan_id === "string" ? input.laporan_id.trim() : "";
  const lama = list.find((l) => l.id === idSama) ?? list.find((l) => kunci(l.judul) === kunci(judul));
  const sekarang = new Date().toISOString();
  const aku: Peminta = { id: user.id, nama: bersihkan(user.name, 80), waktu: sekarang };

  if (lama) {
    let jumlah = lama.peminta.length;
    if (!lama.peminta.some((p) => p.id === user.id)) {
      const { error } = await supabaseAdmin
        .from("mira_lapor_kemampuan")
        .update({ peminta: [...lama.peminta, aku], updated_at: sekarang })
        .eq("id", lama.id);
      if (error) {
        console.error("[mira kemampuan] gagal tambah peminta:", error.message);
        return gagal("Laporan ini sudah ada, tapi sistem gagal menambahkan nama penanya.");
      }
      jumlah += 1;
    }
    // Dulu tidak sampai ke siapa pun → coba kabari lagi. Selain itu tidak dikirim ulang.
    let dikabari = 0;
    if (lama.status === "baru" && lama.terkirim === 0) {
      dikabari = await kabariAdmin(user, lama.id, lama.judul, kegunaan, contoh);
      if (dikabari > 0) await catatTerkirim(lama.id, dikabari);
    }
    return {
      status: "sudah_pernah_dilaporkan",
      dilaporkan: true,
      judul: lama.judul,
      keputusan_admin: lama.status === "baru" ? "belum diputuskan" : lama.status,
      jumlah_peminta: jumlah,
      admin_dikabari_sekarang: dikabari,
      catatan:
        "Nama penanya tercatat sebagai peminta. Kalau admin_dikabari_sekarang = 0, jangan bilang baru saja mengirim " +
        "kabar ke Admin; bilang kemampuan ini sudah pernah dilaporkan dan sebut keputusannya.",
    };
  }

  // REM: batas laporan baru per orang per hari.
  const { count, error: hitungErr } = await supabaseAdmin
    .from("mira_lapor_kemampuan")
    .select("id", { count: "exact", head: true })
    .eq("pelapor_id", user.id)
    .gte("created_at", new Date(Date.now() - DAY_MS).toISOString());
  if (hitungErr) return gagal("Sistem gagal memeriksa batas laporan harian, jadi laporannya belum tersimpan.");
  if ((count ?? 0) >= MAX_LAPORAN_BARU_PER_HARI) {
    return {
      status: "ditolak",
      dilaporkan: false,
      alasan: `Penanya sudah membuat ${MAX_LAPORAN_BARU_PER_HARI} laporan baru dalam 24 jam. Coba lagi besok.`,
    };
  }

  const { data, error } = await supabaseAdmin
    .from("mira_lapor_kemampuan")
    .insert({ judul, kegunaan: kegunaan || null, contoh_permintaan: contoh || null, pelapor_id: user.id, peminta: [aku] })
    .select("id")
    .single();
  if (error || !data) {
    console.error("[mira kemampuan] gagal simpan:", error?.message);
    return gagal("Sistem gagal menyimpan laporannya.");
  }
  const id = String((data as any).id);
  const dikabari = await kabariAdmin(user, id, judul, kegunaan, contoh);
  if (dikabari > 0) await catatTerkirim(id, dikabari);
  return {
    status: dikabari > 0 ? "dilaporkan" : "tersimpan_belum_terkirim",
    dilaporkan: true,
    judul,
    admin_dikabari_sekarang: dikabari,
    catatan:
      dikabari > 0
        ? `Laporan tersimpan dan ${dikabari} Admin/CEO dikabari. Belum ada keputusan; jangan janji kemampuannya akan ditambahkan.`
        : "Laporan tersimpan, tapi TIDAK ada Admin/CEO lain yang berhasil dikabari. Sampaikan apa adanya.",
  };
}

// ---------- ALAT OTAK: putuskan_kemampuan (ADMIN/CEO — gate di route) ----------
export async function handlePutuskanKemampuan(user: Aktor, input: any): Promise<Sinyal> {
  const tolak = (alasan: string, extra?: Sinyal): Sinyal => ({ status: "gagal", tercatat: false, alasan, ...(extra ?? {}) });
  const id = typeof input?.laporan_id === "string" ? input.laporan_id.trim() : "";
  const keputusan = KEPUTUSAN_KEMAMPUAN.find((k) => k === input?.keputusan);
  if (!RE_UUID.test(id)) return tolak("laporan_id tidak valid. Ambil dari laporan_kemampuan di KONTEKS SISTEM.");
  if (!keputusan) return tolak("Keputusannya belum jelas. Tanyakan ke penanya.");

  const { data: row, error } = await supabaseAdmin
    .from("mira_lapor_kemampuan")
    .select(SELECT_LAPORAN)
    .eq("id", id)
    .maybeSingle();
  if (error) return tolak("Sistem gagal membaca laporannya.");
  if (!row) return tolak("Laporan itu tidak ditemukan.");
  const l = toLaporan(row);

  if (l.status === keputusan) {
    return { status: "sudah_begitu", tercatat: true, judul: l.judul, keputusan, diputuskan_oleh: l.diputuskan_nama };
  }
  // Sudah diputuskan sebelumnya → jangan ditimpa diam-diam. disetujui → selesai itu alur wajar.
  const alurWajar = l.status === "baru" || (l.status === "disetujui" && keputusan === "selesai");
  if (!alurWajar && input?.ganti_keputusan !== true) {
    return tolak(
      "Laporan ini sudah diputuskan. Sampaikan keputusan sebelumnya dan tanyakan apakah penanya mau menggantinya; " +
        "kalau ya, panggil lagi dengan ganti_keputusan = true.",
      { keputusan_sebelumnya: l.status, diputuskan_oleh: l.diputuskan_nama }
    );
  }

  const sekarang = new Date().toISOString();
  const { data: ubah, error: upErr } = await supabaseAdmin
    .from("mira_lapor_kemampuan")
    .update({
      status: keputusan,
      catatan_admin: bersihkan(input?.catatan, 300) || null,
      diputuskan_oleh: user.id,
      diputuskan_nama: bersihkan(user.name, 80),
      diputuskan_at: sekarang,
      updated_at: sekarang,
    })
    .eq("id", id)
    .eq("status", l.status) // kalau Admin lain barusan memutuskan, jangan ditimpa
    .select("id");
  if (upErr) return tolak("Sistem gagal menyimpan keputusannya.");
  if (!Array.isArray(ubah) || ubah.length === 0) {
    return tolak("Laporan ini barusan diputuskan orang lain, jadi keputusanmu belum tercatat.");
  }
  return {
    status: "tercatat",
    tercatat: true,
    judul: l.judul,
    keputusan,
    peminta: l.peminta.map((p) => p.nama).slice(0, 10),
    catatan:
      keputusan === "disetujui"
        ? "Baru DISETUJUI untuk ditambahkan. Kemampuannya BELUM bisa dipakai sampai programmer mengerjakannya; jangan mengaku sudah bisa. Programmer dan peminta TIDAK dikabari otomatis."
        : "Keputusan tersimpan. Peminta TIDAK dikabari otomatis; mereka tahu kalau bertanya lagi ke kamu.",
  };
}