import { attachFallbackLabel } from "@/lib/shareAttach";

// Teks preview 1 pesan — dipakai daftar chat (/api/conversations) DAN notifikasi
// push APK, biar label pesan non-teks (📷 Foto, 🎙️ Pesan Suara, …) selalu sama.
// (Dipindah apa adanya dari src/app/api/conversations/route.ts.)
export function previewFrom(m: {
  content?: string | null;
  attachment_type?: string | null;
  attachment_name?: string | null;
  poll_id?: string | null;
  is_deleted?: boolean | null;
}): string {
  if (m.is_deleted) return "🚫 Pesan dihapus";
  const text = (m.content ?? "").trim();
  if (text) return text;
  if (m.poll_id) return "📊 Polling";
  if (m.attachment_type === "image") return "📷 Foto";
  if (m.attachment_type === "video") return "🎬 Video";
  if (m.attachment_type === "gif") return "🖼️ GIF";
  if (m.attachment_type === "voice") return "🎙️ Pesan Suara";
  if (m.attachment_type) return attachFallbackLabel(m.attachment_type, m.attachment_name);
  return "";
}
