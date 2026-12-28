import type { Poll } from "@/lib/polls";

// Satu item di album (banyak foto/video dalam 1 pesan, ala WA).
export type AlbumItem = {
  url: string;              // path storage (atau URL eksternal)
  type: string;             // "image" | "video"
  name?: string | null;
  size?: number | null;
  caption?: string | null;  // caption per-foto (kebuka pas di-zoom)
};

// Reaction emoji untuk 1 pesan — grouped by emoji dengan count.
// NOTE: tipe ini duplicate ringan dari src/lib/reactions.ts, biar UI
// nggak perlu import dari server-only module.
export type MessageReaction = {
  emoji: string;
  count: number;
  users: string[]; // user IDs
  me: boolean;     // apakah current user juga react dengan emoji ini
};

// Shape bubble yang diterima UI (DM & grup disamakan di client).
export type BubbleMsg = {
  id: string;
  sender_id: string;
  sender_name?: string;
  sender_role?: string;
  sender_photo_url?: string | null; // grup: foto profil pengirim
  content: string;
  reply_to_id?: string | null;
  pinned_at?: string | null;
  is_deleted: boolean;
  edited_at: string | null;
  created_at: string;
  attachment_url: string | null;
  attachment_type: string | null;
  attachment_name: string | null;
  attachment_size: number | null;
  attachment_duration?: number | null; // detik, buat voice note
  attachment_signed_url?: string | null;
  // Album: attachments = path mentah, attachments_signed = url udah di-sign (siap tampil).
  attachments?: AlbumItem[] | null;
  attachments_signed?: AlbumItem[] | null;
  poll_id?: string | null;
  poll?: Poll | null;

  // DM
  is_read?: boolean;
  receiver_id?: string;

  // Group
  read_count?: number;
  mentions_user_ids?: string[] | null;
  mentions_all?: boolean | null;

  // Forwarded info (ala Telegram "Forwarded from")
  is_forwarded?: boolean;
  forwarded_from_user_id?: string | null;
  forwarded_from_name?: string | null;

  // Reactions (grup & DM) — di-attach server-side oleh attachReactions()
  reactions?: MessageReaction[];

  // Pesan Berbintang (per-user) — di-attach server-side oleh attachStarred()
  starred?: boolean;
};

export type ConvKind = "dm" | "group";

// Pesan media (voice/foto/video/gif) — tidak bisa disalin sebagai teks (poin 5).
export function isMediaMsg(
  m: Pick<BubbleMsg, "attachment_url" | "attachment_type" | "attachments">
): boolean {
  if (Array.isArray(m.attachments) && m.attachments.length > 0) return true;
  if (!m.attachment_url) return false;
  const t = (m.attachment_type ?? "").toLowerCase();
  return (
    t === "voice" ||
    t === "image" ||
    t === "video" ||
    t === "video_note" ||
    t === "gif" ||
    t.startsWith("image/") ||
    t.startsWith("video/") ||
    t.startsWith("audio/")
  );
}

// Boleh "Salin": bukan media, belum dihapus, dan ada teks/nama lampiran.
export function canCopyMsg(m: BubbleMsg): boolean {
  if (m.is_deleted) return false;
  if (isMediaMsg(m)) return false;
  return !!(m.content || m.attachment_name);
}
