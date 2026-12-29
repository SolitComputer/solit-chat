import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { attachSignedUrls } from "@/lib/storage";
import { attachPolls } from "@/lib/polls";
import { attachFallbackLabel } from "@/lib/shareAttach";
import { clearMarkedUnread, mutedUserIds } from "@/lib/convState";
import { attachStarred } from "@/lib/starred";
import { filterHidden } from "@/lib/hiddenMessages";
import { sendChatReadSync, sendPushToUsers } from "@/lib/push";
import { previewFrom } from "@/lib/msgPreview";
import { attachReactions } from "@/lib/reactions";

export const runtime = "nodejs";

const SELECT =
  "id, sender_id, receiver_id, content, is_read, is_deleted, edited_at, created_at, " +
  "attachment_url, attachment_type, attachment_name, attachment_size, attachment_duration, " +
  "reply_to_id, pinned_at, poll_id, attachments, " +
  "is_forwarded, forwarded_from_user_id, forwarded_from_name";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Sanitasi array album dari body — cuma field yang diizinin, cap 20 item.
function sanitizeAlbum(raw: unknown): Array<{
  url: string; type: string; name: string | null; size: number | null; caption: string | null;
}> {
  if (!Array.isArray(raw)) return [];
  const out: any[] = [];
  for (const it of raw) {
    const url = typeof it?.url === "string" ? it.url.trim() : "";
    if (!url) continue;
    out.push({
      url,
      type: typeof it?.type === "string" && it.type ? it.type : "image",
      name: typeof it?.name === "string" ? it.name : null,
      size: typeof it?.size === "number" ? it.size : null,
      caption: typeof it?.caption === "string" ? it.caption.slice(0, 1000) : null,
    });
    if (out.length >= 20) break;
  }
  return out;
}

// GET /api/dm?with=<userId> — ambil riwayat DM dengan satu user.
// Juga menandai pesan masuk is_read=true (tanpa broadcast — client yang broadcast "read").
// PAGINATION: default ambil 40 TERBARU; ?before=<ISO> buat "muat pesan lebih lama".
export const GET = withAuth(async (req, _ctx, user) => {
  const { searchParams } = new URL(req.url);
  const withId = searchParams.get("with");
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "40"), 100);
  const beforeRaw = searchParams.get("before");
  const before =
    beforeRaw && !Number.isNaN(Date.parse(beforeRaw)) ? beforeRaw : null;
  // Mode "loncat ke pesan" (dari pencarian global): ?since=<ISO> → ambil pesan
  // MULAI dari waktu itu ke depan (urut naik), maks 200. has_newer = masih ada lanjutannya.
  const sinceRaw = searchParams.get("since");
  const since =
    !before && sinceRaw && !Number.isNaN(Date.parse(sinceRaw)) ? sinceRaw : null;
  if (!withId || !UUID.test(withId)) {
    return NextResponse.json({ success: false, message: "Parameter 'with' tidak valid" }, { status: 400 });
  }
  // Bersihkan Obrolan (poin 11): sembunyikan pesan sebelum cleared_at untuk user ini.
  const { data: clr } = await supabaseAdmin
    .from("chat_cleared")
    .select("cleared_at")
    .eq("user_id", user.id)
    .eq("peer_type", "dm")
    .eq("peer_id", withId)
    .maybeSingle();
  const clearedAt = (clr as any)?.cleared_at ?? null;

  let msgQuery = supabaseAdmin
    .from("messages")
    .select(SELECT)
    .or(
      `and(sender_id.eq.${user.id},receiver_id.eq.${withId}),` +
        `and(sender_id.eq.${withId},receiver_id.eq.${user.id})`
    );
  if (clearedAt) msgQuery = msgQuery.gt("created_at", clearedAt);
  if (before) msgQuery = msgQuery.lt("created_at", before);
  if (since) msgQuery = msgQuery.gte("created_at", since);
  const sinceLimit = 200;
  // Normal: TERBARU dulu (desc) + limit. Mode since: urut naik dari titik itu.
  const { data, error } = since
    ? await msgQuery.order("created_at", { ascending: true }).limit(sinceLimit)
    : await msgQuery.order("created_at", { ascending: false }).limit(limit);
  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
  // Normal: masih ada pesan lebih lama kalau batch penuh. Since: anggap ada (boleh scroll ke atas).
  const hasMore = since ? true : (data?.length ?? 0) === limit;
  const hasNewer = since ? (data?.length ?? 0) === sinceLimit : false;
  // Kronologis (lama → baru) buat ditampilkan.
  const rows = since ? ((data ?? []) as any[]) : ((data ?? []) as any[]).reverse();

  // Tandai pesan masuk dari lawan jadi sudah dibaca — HANYA pas buka chat
  // (bukan saat pagination "muat lebih lama").
  let readChanged = false;
  if (!before) {
    // Buka chat = hapus tanda "belum dibaca" manual (kalau ada).
    void clearMarkedUnread(user.id, "dm", withId);
    const { data: toRead } = await supabaseAdmin
      .from("messages")
      .select("id")
      .eq("sender_id", withId)
      .eq("receiver_id", user.id)
      .eq("is_read", false);
    if (toRead && toRead.length > 0) {
      await supabaseAdmin
        .from("messages")
        .update({ is_read: true })
        .eq("sender_id", withId)
        .eq("receiver_id", user.id)
        .eq("is_read", false);
      readChanged = true;
      // Poin 8: dibaca di perangkat mana pun → notif chat ini di HP ikut hilang.
      void sendChatReadSync(user.id, "dm", withId);
    }
  }

  // "Hapus untuk saya" → buang pesan yang disembunyikan user ini.
  const visibleRows = await filterHidden(rows as any[], "dm", user.id);
  const withSigned = await attachSignedUrls(visibleRows as any[]);
  const withPolls = await attachPolls(withSigned as any[], user.id);
  // Attach reactions per pesan (grouped by emoji + flag `me`)
  const withReactions = await attachReactions(
    withPolls,
    "dm_message_reactions",
    user.id
  );
  // Flag ⭐ per-user (Pesan Berbintang)
  const withStar = await attachStarred(withReactions as any[], "dm", user.id);
  return NextResponse.json({
    success: true,
    messages: withStar,
    has_more: hasMore,
    has_newer: hasNewer,
    read_changed: readChanged,
  });
});

// POST /api/dm — kirim DM. Tidak broadcast dari server — client yang broadcast.
export const POST = withAuth(async (req, _ctx, user) => {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }
  const {
    receiver_id,
    content,
    attachment_url,
    attachment_type,
    attachment_name,
    attachment_size,
    attachment_duration,
    reply_to_id,
    poll_id,
    attachments,
  } = body ?? {};

  if (!receiver_id || !UUID.test(receiver_id)) {
    return NextResponse.json({ success: false, message: "receiver_id tidak valid" }, { status: 400 });
  }
  const text = typeof content === "string" ? content.trim() : "";
  const hasAttach = typeof attachment_url === "string" && attachment_url.length > 0;
  const hasPoll = typeof poll_id === "string" && UUID.test(poll_id);
  const album = sanitizeAlbum(attachments);
  const hasAlbum = album.length > 0;
  if (!text && !hasAttach && !hasPoll && !hasAlbum) {
    return NextResponse.json({ success: false, message: "Pesan kosong" }, { status: 400 });
  }
  if (text.length > 4000) {
    return NextResponse.json({ success: false, message: "Pesan terlalu panjang" }, { status: 400 });
  }

  const insertBody: Record<string, any> = {
    sender_id: user.id,
    receiver_id,
    content: text,
  };
  if (hasAttach) {
    insertBody.attachment_url = attachment_url;
    insertBody.attachment_type = attachment_type ?? "file";
    insertBody.attachment_name = attachment_name ?? null;
    insertBody.attachment_size =
      typeof attachment_size === "number" ? attachment_size : null;
    if (typeof attachment_duration === "number") {
      insertBody.attachment_duration = Math.max(0, Math.round(attachment_duration));
    }
  }
  if (typeof reply_to_id === "string" && UUID.test(reply_to_id)) {
    insertBody.reply_to_id = reply_to_id;
  }
  if (hasPoll) {
    insertBody.poll_id = poll_id;
  }
  if (hasAlbum) {
    insertBody.attachments = album;
  }

  // Forwarded info (opsional) — hanya diisi kalau pesan ini hasil forward
  if (body?.is_forwarded === true) {
    insertBody.is_forwarded = true;
    if (typeof body?.forwarded_from_user_id === "string" && UUID.test(body.forwarded_from_user_id)) {
      insertBody.forwarded_from_user_id = body.forwarded_from_user_id;
    }
    if (typeof body?.forwarded_from_name === "string") {
      insertBody.forwarded_from_name = body.forwarded_from_name.slice(0, 120);
    }
  }

  const { data, error } = await supabaseAdmin
    .from("messages")
    .insert(insertBody)
    .select(SELECT)
    .single();
  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }

  const [withSigned] = await attachSignedUrls([data as any]);
  const [withPoll] = await attachPolls([withSigned as any], user.id);

  // Fire-and-forget push ke penerima. Body pakai teks pesan, fallback ke
  // deskripsi lampiran kalau kosong. Jangan await — jangan block response.
  const pushBody =
    text ||
    (hasAlbum
      ? `📷 ${album.length} Foto`
      : hasAttach
      ? attachment_type === "image"
        ? "📷 Foto"
        : attachment_type === "voice"
        ? "🎤 Pesan suara"
        : attachment_type === "video_note"
        ? "📹 Pesan kamera"
        : attachment_type === "video"
        ? "🎥 Video"
        : attachment_type === "location" || attachment_type === "contact"
        ? attachFallbackLabel(attachment_type, attachment_name)
        : "📎 Lampiran"
      : hasPoll
      ? "📊 Polling"
      : "Pesan baru");
  // Jangan push kalau chat ke diri sendiri (Pesan Anda / catatan pribadi).
  // Fire-and-forget: penerima yang membisukan chat ini → tidak dikirimi push.
  if (receiver_id !== user.id) {
    (async () => {
      const muted = await mutedUserIds([receiver_id], "dm", user.id);
      if (muted.has(receiver_id)) return;
      // Foto profil pengirim → avatar notif chat (APK baru).
      const { data: me } = await supabaseAdmin
        .from("users")
        .select("profile_photo_url")
        .eq("id", user.id)
        .maybeSingle();
      await sendPushToUsers([receiver_id], {
        title: user.name,
        body: pushBody,
        data: { type: "dm", from: user.id, url: `/dm/${user.id}` },
        chat: {
          type: "dm",
          id: user.id,
          name: user.name,
          avatarPath: (me as any)?.profile_photo_url ?? null,
          senderName: user.name,
          preview:
            previewFrom({
              content: text,
              attachment_type: hasAttach ? attachment_type ?? "file" : null,
              attachment_name,
              poll_id: hasPoll ? poll_id : null,
            }) || pushBody,
        },
      });
    })().catch(() => {});
  }
  // Fresh message baru dibuat → belum mungkin ada reactions, langsung []
  return NextResponse.json({ success: true, message: { ...withPoll, reactions: [] } });
});
