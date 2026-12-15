import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const CHAT_BUCKET = "chat-uploads";

let ensured = false;
export async function ensureChatBucket(): Promise<void> {
  if (ensured) return;
  // createBucket error kalau udah ada — aman diabaikan.
  try {
    const { data } = await supabaseAdmin.storage.getBucket(CHAT_BUCKET);
    if (data?.name === CHAT_BUCKET) {
      ensured = true;
      return;
    }
  } catch {
    /* lanjut create */
  }
  try {
    await supabaseAdmin.storage.createBucket(CHAT_BUCKET, { public: false });
  } catch (err) {
    // kalau sudah ada, abaikan; selain itu re-throw
    const msg = (err as any)?.message ?? String(err);
    if (!/already\s*exists/i.test(msg)) {
      console.error("[ensureChatBucket]", err);
    }
  }
  ensured = true;
}

// Ambil signed URL per attachment. Terima daftar pesan apa saja yang punya
// kolom attachment_url (path di bucket), tambahkan attachment_signed_url.
export async function attachSignedUrls<T extends { attachment_url?: string | null }>(
  rows: T[]
): Promise<Array<T & { attachment_signed_url?: string | null }>> {
  const paths = rows
    .map((r) => r.attachment_url)
    .filter((p): p is string => typeof p === "string" && p.length > 0);
  if (paths.length === 0) return rows;

  const uniq = Array.from(new Set(paths));
  const { data } = await supabaseAdmin.storage
    .from(CHAT_BUCKET)
    .createSignedUrls(uniq, 3600);
  const map = new Map<string, string>();
  (data ?? []).forEach((d) => {
    if (d?.path && d?.signedUrl) map.set(d.path, d.signedUrl);
  });
  return rows.map((r) =>
    r.attachment_url
      ? { ...r, attachment_signed_url: map.get(r.attachment_url) ?? null }
      : r
  );
}
