import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const CHAT_BUCKET = "chat-uploads";

let ensured = false;
export async function ensureChatBucket(): Promise<void> {
  if (ensured) return;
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
    const msg = (err as any)?.message ?? String(err);
    if (!/already\s*exists/i.test(msg)) console.error("[ensureChatBucket]", err);
  }
  ensured = true;
}

function isExternalUrl(u: string): boolean {
  return /^https?:\/\//i.test(u);
}

// Untuk tiap pesan dengan attachment_url:
// - URL penuh (http/https → GIF eksternal, dll) → attachment_signed_url = url apa adanya.
// - Path storage → generate signed URL (1 jam).
export async function attachSignedUrls<T extends { attachment_url?: string | null }>(
  rows: T[]
): Promise<Array<T & { attachment_signed_url?: string | null }>> {
  const paths: string[] = [];
  for (const r of rows) {
    const u = r.attachment_url;
    if (typeof u === "string" && u.length > 0 && !isExternalUrl(u)) paths.push(u);
  }
  const uniq = Array.from(new Set(paths));
  const map = new Map<string, string>();
  if (uniq.length > 0) {
    const { data } = await supabaseAdmin.storage
      .from(CHAT_BUCKET)
      .createSignedUrls(uniq, 3600);
    (data ?? []).forEach((d) => {
      if (d?.path && d?.signedUrl) map.set(d.path, d.signedUrl);
    });
  }
  return rows.map((r) => {
    const u = r.attachment_url;
    if (!u) return r;
    if (isExternalUrl(u)) return { ...r, attachment_signed_url: u };
    return { ...r, attachment_signed_url: map.get(u) ?? null };
  });
}
