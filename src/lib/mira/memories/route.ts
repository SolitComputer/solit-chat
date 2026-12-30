// Halaman Memori di profil Mira: lihat, koreksi, dan hapus ingatan.
// Hak akses dicek DI SINI dari JWT, bukan dari tampilan:
//   ADMIN/CEO  : lihat, koreksi, hapus SEMUA ingatan.
//   Role lain  : lihat & hapus ingatan tentang DIRINYA sendiri saja.
import { NextResponse } from "next/server";
import { withAuth, type AuthUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { canSeeSensitive, canUseMira } from "@/lib/mira/access";
import { cekIsi } from "@/lib/mira/memory";

export const runtime = "nodejs";

const RE_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const SELECT_MEMORI = "id, user_id, jenis, isi, updated_at, diubah_nama";
const PER_HALAMAN = 1000; // batas baris PostgREST sekali ambil

type Baris = {
  id: string;
  user_id: string;
  jenis: "orang" | "hal";
  isi: string;
  updated_at: string;
  diubah_nama: string | null;
};

const gagal = (message: string, status: number) => NextResponse.json({ success: false, message }, { status });

function keItem(b: Baris) {
  return { id: b.id, isi: b.isi, updated_at: b.updated_at, diubah_nama: b.diubah_nama };
}

async function ambilMemori(user: AuthUser, admin: boolean): Promise<Baris[] | null> {
  const out: Baris[] = [];
  for (let dari = 0; ; dari += PER_HALAMAN) {
    let q = supabaseAdmin.from("mira_memories").select(SELECT_MEMORI).eq("is_active", true);
    if (!admin) q = q.eq("user_id", user.id).eq("jenis", "orang");
    const { data, error } = await q
      .order("updated_at", { ascending: false })
      .order("id", { ascending: true })
      .range(dari, dari + PER_HALAMAN - 1);
    if (error) {
      console.error("[mira memori] gagal baca:", error.message);
      return null;
    }
    out.push(...((data ?? []) as Baris[]));
    if ((data ?? []).length < PER_HALAMAN) return out;
  }
}

export const GET = withAuth(async (_req, _ctx, user) => {
  if (!canUseMira(user)) return gagal("Mira tidak tersedia untuk role Anda.", 403);
  const admin = canSeeSensitive(user);
  const baris = await ambilMemori(user, admin);
  if (!baris) return gagal("Gagal memuat memori. Coba lagi ya.", 500);

  const orang = baris.filter((b) => b.jenis === "orang");
  const ids = [...new Set(orang.map((b) => b.user_id))];
  const nama = new Map<string, string>([[user.id, user.name]]);
  if (admin && ids.length > 0) {
    const { data, error } = await supabaseAdmin.from("users").select("id, name").in("id", ids);
    if (error) console.error("[mira memori] gagal baca nama:", error.message);
    for (const u of (data ?? []) as { id: string; name: string | null }[]) nama.set(u.id, u.name ?? "Tanpa nama");
  }
  return NextResponse.json({
    success: true,
    admin,
    orang: ids
      .map((id) => ({
        user_id: id,
        nama: nama.get(id) ?? "Tanpa nama",
        ingatan: orang.filter((b) => b.user_id === id).map(keItem),
      }))
      .sort((a, b) => a.nama.localeCompare(b.nama, "id")),
    hal: baris.filter((b) => b.jenis === "hal").map(keItem),
  });
});

// Koreksi isi — khusus ADMIN/CEO. Isinya melewati rem yang sama dengan ingatan dari Mira.
export const PATCH = withAuth(async (req, _ctx, user) => {
  if (!canUseMira(user) || !canSeeSensitive(user)) return gagal("Hanya Admin/CEO yang boleh mengubah memori.", 403);
  const body = (await req.json().catch(() => null)) as { id?: unknown; isi?: unknown } | null;
  const id = typeof body?.id === "string" ? body.id : "";
  if (!RE_UUID.test(id)) return gagal("Memori tidak ditemukan.", 400);
  const cek = cekIsi(body?.isi);
  if (!cek.ok) return gagal(cek.alasan, 400);

  const { data, error } = await supabaseAdmin
    .from("mira_memories")
    .update({ isi: cek.isi, updated_at: new Date().toISOString(), diubah_oleh: user.id, diubah_nama: user.name })
    .eq("id", id)
    .eq("is_active", true)
    .select(SELECT_MEMORI);
  if (error) {
    console.error("[mira memori] gagal ubah:", error.message);
    return gagal("Gagal menyimpan. Memorinya belum berubah.", 500);
  }
  const baris = ((data ?? []) as Baris[])[0];
  if (!baris) return gagal("Memori ini sudah tidak ada.", 404);
  return NextResponse.json({ success: true, ingatan: keItem(baris) });
});

export const DELETE = withAuth(async (req, _ctx, user) => {
  if (!canUseMira(user)) return gagal("Mira tidak tersedia untuk role Anda.", 403);
  const id = new URL(req.url).searchParams.get("id") ?? "";
  if (!RE_UUID.test(id)) return gagal("Memori tidak ditemukan.", 400);

  let q = supabaseAdmin
    .from("mira_memories")
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq("id", id)
    .eq("is_active", true);
  if (!canSeeSensitive(user)) q = q.eq("user_id", user.id).eq("jenis", "orang");
  const { data, error } = await q.select("id");
  if (error) {
    console.error("[mira memori] gagal hapus:", error.message);
    return gagal("Gagal menghapus. Memorinya belum terhapus.", 500);
  }
  if ((data ?? []).length === 0) return gagal("Memori ini sudah tidak ada.", 404);
  return NextResponse.json({ success: true });
});