// Pesan Berbintang — helper server (tabel chat_starred_messages, per-user).
// Tahan banting kalau migrasi 2026-12-28_starred.sql belum dijalankan:
// error diabaikan → semua pesan dianggap tidak berbintang.
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export type StarType = "dm" | "group";

// Tambah field `starred` (boolean) ke tiap pesan.
export async function attachStarred<T extends { id: string }>(
  rows: T[],
  type: StarType,
  userId: string
): Promise<Array<T & { starred: boolean }>> {
  const ids = rows.map((r) => r.id).filter(Boolean);
  const set = new Set<string>();
  if (ids.length > 0) {
    try {
      const { data, error } = await supabaseAdmin
        .from("chat_starred_messages")
        .select("message_id")
        .eq("user_id", userId)
        .eq("message_type", type)
        .in("message_id", ids);
      if (!error) (data ?? []).forEach((r: any) => set.add(r.message_id));
    } catch {
      /* tabel belum ada → anggap kosong */
    }
  }
  return rows.map((r) => ({ ...r, starred: set.has(r.id) }));
}
