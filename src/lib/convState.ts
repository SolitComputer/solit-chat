// Helper server untuk state per-user di chat_conversation_states
// (tandai belum dibaca & bisukan notifikasi).
//
// SENGAJA tahan banting kalau migrasi 2026-12-28_unread_mute.sql BELUM dijalankan:
// pakai select("*") (kolom yang belum ada = undefined, bukan error) dan error diabaikan,
// supaya kirim pesan / push / sidebar tetap jalan normal.
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export type PeerType = "dm" | "group";

export const MUTE_FOREVER = "9999-12-31T23:59:59.000Z";

export function isMutedUntil(mutedUntil: string | null | undefined): boolean {
  if (!mutedUntil) return false;
  const t = Date.parse(mutedUntil);
  return Number.isFinite(t) && t > Date.now();
}

// Dari daftar userIds, kembalikan yang SEDANG membisukan percakapan (peerType, peerId).
//   DM   : peerId = id PENGIRIM (dari sudut pandang penerima)
//   Grup : peerId = id grup
export async function mutedUserIds(userIds: string[], peerType: PeerType, peerId: string): Promise<Set<string>> {
  const out = new Set<string>();
  if (userIds.length === 0) return out;
  try {
    const { data, error } = await supabaseAdmin
      .from("chat_conversation_states")
      .select("*")
      .eq("peer_type", peerType)
      .eq("peer_id", peerId)
      .in("user_id", userIds);
    if (error) return out;
    (data ?? []).forEach((r: any) => {
      if (isMutedUntil(r?.muted_until)) out.add(r.user_id);
    });
  } catch {
    /* migrasi belum jalan / jaringan — anggap nggak ada yang mute */
  }
  return out;
}

// Chat dibuka → hapus tanda "belum dibaca" manual. Fire-and-forget, error diabaikan.
export async function clearMarkedUnread(userId: string, peerType: PeerType, peerId: string): Promise<void> {
  try {
    await supabaseAdmin
      .from("chat_conversation_states")
      .update({ marked_unread_at: null })
      .eq("user_id", userId)
      .eq("peer_type", peerType)
      .eq("peer_id", peerId)
      .not("marked_unread_at", "is", null);
  } catch {
    /* silent */
  }
}
