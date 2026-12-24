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
export async function attachSignedUrls<
  T extends { attachment_url?: string | null; attachments?: any[] | null }
>(
  rows: T[]
): Promise<
  Array<T & { attachment_signed_url?: string | null; attachments_signed?: any[] | null }>
> {
  // Kumpulin SEMUA path yang perlu di-sign: attachment_url (foto tunggal) +
  // tiap url di dalam attachments[] (album). Sign sekali batch, hemat.
  const paths: string[] = [];
  const pushPath = (u: unknown) => {
    if (typeof u === "string" && u.length > 0 && !isExternalUrl(u)) paths.push(u);
  };
  for (const r of rows) {
    pushPath(r.attachment_url);
    if (Array.isArray(r.attachments)) {
      for (const it of r.attachments) pushPath(it?.url);
    }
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
  const signOne = (u: unknown): string | null => {
    if (typeof u !== "string" || u.length === 0) return null;
    if (isExternalUrl(u)) return u;
    return map.get(u) ?? null;
  };
  return rows.map((r) => {
    const out: any = { ...r };
    if (typeof r.attachment_url === "string" && r.attachment_url.length > 0) {
      out.attachment_signed_url = signOne(r.attachment_url);
    }
    if (Array.isArray(r.attachments)) {
      // attachments_signed = tiap item sama, tapi url udah di-sign (siap tampil).
      out.attachments_signed = r.attachments.map((it: any) => ({
        ...it,
        url: signOne(it?.url),
      }));
    }
    return out;
  });
}