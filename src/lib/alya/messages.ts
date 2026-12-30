// Riwayat chat Alya, terpisah per user.
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { AlyaDataError } from "@/lib/alya/errors";
import type { AlyaMessage } from "@/lib/alya/types";

const SELECT = "id, role, content, metadata, created_at";

function fail(action: string, error: { message: string }): never {
  console.error(`[alya] gagal ${action} riwayat:`, error.message);
  throw new AlyaDataError("db", `Riwayat chat Alya gagal di${action}. Coba lagi, atau hubungi admin kalau terus terjadi.`);
}

// Pesan TERBARU, dikembalikan urut lama → baru. `before` untuk memuat yang lebih lama.
export async function listMessages(userId: string, limit: number, before?: string): Promise<AlyaMessage[]> {
  let query = supabaseAdmin.from("alya_messages").select(SELECT).eq("user_id", userId);
  if (before) query = query.lt("created_at", before);
  const { data, error } = await query.order("created_at", { ascending: false }).limit(limit);
  if (error) fail("baca", error);
  return ((data ?? []) as AlyaMessage[]).reverse();
}

export async function saveMessage(
  userId: string,
  role: AlyaMessage["role"],
  content: string,
  metadata: Record<string, unknown> | null = null
): Promise<AlyaMessage> {
  const { data, error } = await supabaseAdmin
    .from("alya_messages")
    .insert({ user_id: userId, role, content, metadata })
    .select(SELECT)
    .single();
  if (error) fail("simpan", error);
  return data as AlyaMessage;
}
