// "Hapus untuk saya" — helper server (tabel chat_hidden_messages, per-user).
// Pesan aslinya TIDAK diubah; cuma disembunyikan dari tampilan user ini.
// Tahan banting kalau migrasi 2026-12-28_hidden_messages.sql belum dijalankan:
// error diabaikan → tidak ada pesan yang disembunyikan.
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export type HiddenType = "dm" | "group";

/**
 * ID pesan yang disembunyikan user.
 * - `ids` diisi → cek hanya ID itu (dipakai di daftar pesan per room).
 * - `ids` kosong → ambil yang terbaru (maks 2000) — buat sidebar / pencarian.
 */
export async function hiddenMessageIds(
  userId: string,
  type?: HiddenType,
  ids?: string[]
): Promise<Set<string>> {
  const set = new Set<string>();
  if (ids && ids.length === 0) return set;
  try {
    let q = supabaseAdmin.from("chat_hidden_messages").select("message_id").eq("user_id", userId);
    if (type) q = q.eq("message_type", type);
    const { data, error } = ids
      ? await q.in("message_id", ids)
      : await q.order("created_at", { ascending: false }).limit(2000);
    if (!error) (data ?? []).forEach((r: any) => set.add(r.message_id));
  } catch {
    /* tabel belum ada → anggap kosong */
  }
  return set;
}

/** Buang pesan yang disembunyikan user dari daftar. */
export async function filterHidden<T extends { id: string }>(
  rows: T[],
  type: HiddenType,
  userId: string
): Promise<T[]> {
  const hidden = await hiddenMessageIds(userId, type, rows.map((r) => r.id));
  return hidden.size === 0 ? rows : rows.filter((r) => !hidden.has(r.id));
}
