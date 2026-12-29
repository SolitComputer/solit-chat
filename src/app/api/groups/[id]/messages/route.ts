import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { attachSignedUrls } from "@/lib/storage";
import { attachPolls } from "@/lib/polls";
import { attachFallbackLabel } from "@/lib/shareAttach";
import { mutedUserIds } from "@/lib/convState";
import { attachStarred } from "@/lib/starred";
import { filterHidden } from "@/lib/hiddenMessages";
import { sendPushToUsers, type PushChat } from "@/lib/push";
import { previewFrom } from "@/lib/msgPreview";
import { extractMentions } from "@/lib/mentions";
import { attachReactions } from "@/lib/reactions";
import { listGroupEvents } from "@/lib/groupEvents";

export const runtime = "nodejs";

const SELECT =
  "id, group_id, sender_id, sender_name, sender_role, content, reply_to_id, " +
  "is_deleted, edited_at, created_at, pinned_at, poll_id, attachment_duration, " +
  "attachment_url, attachment_type, attachment_name, attachment_size, " +
  "mentions_user_ids, mentions_all, attachments, " +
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

async function assertMember(groupId: string, userId: string) {
  const { data } = await supabaseAdmin
    .from("chat_group_members")
    .select("user_id")
    .eq("group_id", groupId)
    .eq("user_id", userId)
    .maybeSingle();
  return !!data;
}

async function memberIds(groupId: string): Promise<string[]> {
  const { data } = await supabaseAdmin
    .from("chat_group_members")
    .select("user_id")
    .eq("group_id", groupId);
  return (data ?? []).map((r: any) => r.user_id);
}

// Direktori anggota grup (id + nama user asli dari tabel users).
// Dipakai buat parse mention @Name → user_id.
async function memberDirectory(
  groupId: string
): Promise<Array<{ user_id: string; name: string }>> {
  const { data: mem } = await supabaseAdmin
    .from("chat_group_members")
    .select("user_id")
    .eq("group_id", groupId);
  const ids = (mem ?? []).map((r: any) => r.user_id);
  if (ids.length === 0) return [];
  const { data: users } = await supabaseAdmin
    .from("users")
    .select("id, name")
    .in("id", ids);
  return (users ?? []).map((u: any) => ({ user_id: u.id, name: u.name ?? "" }));
}

async function attachSenderPhotos<T extends { sender_id?: string | null }>(
  rows: T[]
): Promise<Array<T & { sender_photo_url?: string | null }>> {
  const ids = Array.from(
    new Set(rows.map((r) => r.sender_id).filter((x): x is string => !!x))
  );
  if (ids.length === 0) return rows.map((r) => ({ ...r, sender_photo_url: null }));
  const { data } = await supabaseAdmin
    .from("users")
    .select("id, profile_photo_url")
    .in("id", ids);
  const map = new Map<string, string | null>();
  (data ?? []).forEach((u: any) => map.set(u.id, u.profile_photo_url ?? null));
  return rows.map((r) => ({
    ...r,
    sender_photo_url: r.sender_id ? map.get(r.sender_id) ?? null : null,
  }));
}

// GET /api/groups/[id]/messages
export const GET = withAuth(async (req, ctx, user) => {
  const { id } = (await ctx.params) as { id: string };
  if (!UUID.test(id)) {
    return NextResponse.json({ success: false, message: "ID grup tidak valid" }, { status: 400 });
  }
  const isMember = await assertMember(id, user.id);
  if (!isMember) {
    return NextResponse.json({ success: false, message: "Bukan anggota grup" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "40"), 100);
  const beforeRaw = searchParams.get("before");
  const before =
    beforeRaw && !Number.isNaN(Date.parse(beforeRaw)) ? beforeRaw : null;
  // Mode "loncat ke pesan" (dari pencarian global): ?since=<ISO> → ambil pesan
  // MULAI dari waktu itu ke depan (urut naik), maks 200. has_newer = masih ada lanjutannya.
  const sinceRaw = searchParams.get("since");
  const since =
    !before && sinceRaw && !Number.isNaN(Date.parse(sinceRaw)) ? sinceRaw : null;

  // Bersihkan Obrolan (poin 11): sembunyikan pesan sebelum cleared_at untuk user ini.
  const { data: clr } = await supabaseAdmin
    .from("chat_cleared")
    .select("cleared_at")
    .eq("user_id", user.id)
    .eq("peer_type", "group")
    .eq("peer_id", id)
    .maybeSingle();
  const clearedAt = (clr as any)?.cleared_at ?? null;

  let msgQuery = supabaseAdmin
    .from("group_messages")
    .select(SELECT)
    .eq("group_id", id);
  if (clearedAt) msgQuery = msgQuery.gt("created_at", clearedAt);
  if (before) msgQuery = msgQuery.lt("created_at", before);
  if (since) msgQuery = msgQuery.gte("created_at", since);
  const sinceLimit = 200;
  // Normal: TERBARU dulu (desc) + limit. Mode since: urut naik dari titik itu.
  const { data: rawMsgs, error } = since
    ? await msgQuery.order("created_at", { ascending: true }).limit(sinceLimit)
    : await msgQuery.order("created_at", { ascending: false }).limit(limit);
  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
  // Masih ada pesan lebih lama kalau batch ini penuh.
  const hasMore = since ? true : (rawMsgs?.length ?? 0) === limit;
  const hasNewer = since ? (rawMsgs?.length ?? 0) === sinceLimit : false;
  // Kronologis (lama → baru) buat ditampilkan.
  const allMsgs = since ? ((rawMsgs ?? []) as any[]) : ((rawMsgs ?? []) as any[]).reverse();
  // "Hapus untuk saya" → buang pesan yang disembunyikan user ini.
  const msgs = await filterHidden(allMsgs, "group", user.id);

  const ids = (msgs ?? []).map((m: any) => m.id);
  const readCount = new Map<string, number>();
  if (ids.length > 0) {
    const { data: reads } = await supabaseAdmin
      .from("group_message_reads")
      .select("message_id, user_id")
      .in("message_id", ids);
    (reads ?? []).forEach((r: any) => {
      readCount.set(r.message_id, (readCount.get(r.message_id) ?? 0) + 1);
    });
  }

  const mids = await memberIds(id);
  const member_count = mids.length;

  // Pesan sistem grup (ganti foto, dll) dalam rentang pesan yang dikirim.
  // Batas bawah: pesan tertua di batch kalau masih ada yang lebih lama.
  // (Pesan di batch sudah pasti > clearedAt, jadi "oldest" otomatis sesudah clearedAt.)
  const oldest: string | null = allMsgs[0]?.created_at ?? null;
  const newest: string | null = allMsgs[allMsgs.length - 1]?.created_at ?? null;
  const evRaw = await listGroupEvents(id, {
    after: !since && hasMore && oldest ? oldest : clearedAt,
    before,
    until: since && hasNewer ? newest : null,
  });
  // Mode "since": cuma event mulai titik loncat.
  const sinceMs = since ? Date.parse(since) : null;
  const evInRange = sinceMs === null ? evRaw : evRaw.filter((e) => Date.parse(e.created_at) >= sinceMs);
  // Ala WA: kabar jadi/berhenti owner cuma dikirim ke orang yang bersangkutan
  // (disaring di server, anggota lain nggak menerimanya sama sekali).
  const events = evInRange.filter(
    (e) => (e.event_type !== "owner_added" && e.event_type !== "owner_removed") || e.target_id === user.id
  );

  const withSigned = await attachSignedUrls((msgs ?? []) as any[]);
  const withPolls = await attachPolls(withSigned as any[], user.id);
  const withPhotos = await attachSenderPhotos(withPolls as any[]);
   const withCounts = withPhotos.map((m: any) => ({
    ...m,
    read_count: readCount.get(m.id) ?? 0,
  }));
  // Attach reactions per pesan (grouped by emoji + flag `me`)
  const withReactions = await attachReactions(
    withCounts,
    "group_message_reactions",
    user.id
  );
  // Flag ⭐ per-user (Pesan Berbintang)
  const withStar = await attachStarred(withReactions as any[], "group", user.id);

  return NextResponse.json({
    success: true,
    messages: withStar,
    has_more: hasMore,
    has_newer: hasNewer,
    member_count,
    member_ids: mids,
    events,
  });
});

// POST /api/groups/[id]/messages
export const POST = withAuth(async (req, ctx, user) => {
  const { id } = (await ctx.params) as { id: string };
  if (!UUID.test(id)) {
    return NextResponse.json({ success: false, message: "ID grup tidak valid" }, { status: 400 });
  }
  const isMember = await assertMember(id, user.id);
  if (!isMember) {
    return NextResponse.json({ success: false, message: "Bukan anggota grup" }, { status: 403 });
  }

  // Grup Pengumuman komunitas: cuma admin komunitas yang boleh posting.
  const { data: grpFlags } = await supabaseAdmin
    .from("chat_groups")
    .select("is_announcement, community_id")
    .eq("id", id)
    .maybeSingle();
  if ((grpFlags as any)?.is_announcement && (grpFlags as any)?.community_id) {
    const { data: cm } = await supabaseAdmin
      .from("chat_community_members")
      .select("role")
      .eq("community_id", (grpFlags as any).community_id)
      .eq("user_id", user.id)
      .maybeSingle();
    if ((cm as any)?.role !== "admin") {
      return NextResponse.json(
        { success: false, message: "Hanya admin komunitas yang bisa kirim pengumuman" },
        { status: 403 }
      );
    }
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }
  const text = typeof body?.content === "string" ? body.content.trim() : "";
  const reply_to_id =
    typeof body?.reply_to_id === "string" && UUID.test(body.reply_to_id) ? body.reply_to_id : null;
  const poll_id =
    typeof body?.poll_id === "string" && UUID.test(body.poll_id) ? body.poll_id : null;
  const attachment_url: string | null =
    typeof body?.attachment_url === "string" && body.attachment_url ? body.attachment_url : null;
  const attachment_type: string | null =
    attachment_url && typeof body?.attachment_type === "string" ? body.attachment_type : null;
  const attachment_name: string | null =
    attachment_url && typeof body?.attachment_name === "string" ? body.attachment_name : null;
  const attachment_size: number | null =
    attachment_url && typeof body?.attachment_size === "number" ? body.attachment_size : null;
  const attachment_duration: number | null =
    attachment_url && typeof body?.attachment_duration === "number"
      ? Math.max(0, Math.round(body.attachment_duration))
      : null;

  const album = sanitizeAlbum(body?.attachments);
  const hasAlbum = album.length > 0;

  // Forwarded info (opsional) — hanya diisi kalau pesan ini hasil forward
  const is_forwarded = body?.is_forwarded === true;
  const forwarded_from_user_id =
    is_forwarded && typeof body?.forwarded_from_user_id === "string" && UUID.test(body.forwarded_from_user_id)
      ? body.forwarded_from_user_id
      : null;
  const forwarded_from_name =
    is_forwarded && typeof body?.forwarded_from_name === "string"
      ? body.forwarded_from_name.slice(0, 120)
      : null;

  if (!text && !attachment_url && !poll_id && !hasAlbum) {
    return NextResponse.json({ success: false, message: "Pesan kosong" }, { status: 400 });
  }
  if (text.length > 4000) {
    return NextResponse.json({ success: false, message: "Pesan terlalu panjang" }, { status: 400 });
  }

  // Parse mention @all / @Name (hanya kalau ada teks). Longest-match terhadap
  // nama anggota grup aktual (lihat src/lib/mentions.ts).
  const directory = text ? await memberDirectory(id) : [];
  const mentions = text ? extractMentions(text, directory) : { user_ids: [], all: false };

  const { data, error } = await supabaseAdmin
    .from("group_messages")
    .insert({
      group_id: id,
      sender_id: user.id,
      sender_name: user.name,
      sender_role: user.role,
      content: text,
      reply_to_id,
      poll_id,
      attachment_url,
      attachment_type,
      attachment_name,
      attachment_size,
      attachment_duration,
      attachments: hasAlbum ? album : null,
      mentions_user_ids: mentions.user_ids.length > 0 ? mentions.user_ids : null,
      mentions_all: mentions.all,
      is_forwarded,
      forwarded_from_user_id,
      forwarded_from_name,
    })
    .select(SELECT)
    .single();
  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }

  const ids = await memberIds(id);
  const [withSigned] = await attachSignedUrls([data as any]);
  const [withPoll] = await attachPolls([withSigned as any], user.id);
  const [withPhoto] = await attachSenderPhotos([withPoll as any]);

  // Fire-and-forget push ke semua member KECUALI pengirim. Yang di-tag (@all
  // atau @Name tertentu) dapat notif KHUSUS dengan title "Kamu disebut".
  const otherMemberIds = ids.filter((uid) => uid !== user.id);
  if (otherMemberIds.length > 0) {
    (async () => {
      const { data: g } = await supabaseAdmin
        .from("chat_groups")
        .select("name, avatar_url")
        .eq("id", id)
        .maybeSingle();
      const groupName = (g as any)?.name ?? "Grup";
      const preview =
        text ||
        (hasAlbum
          ? `📷 ${album.length} Foto`
          : attachment_url
          ? attachment_type === "image"
            ? "📷 Foto"
            : attachment_type === "voice"
            ? "🎤 Pesan suara"
            : attachment_type === "video"
            ? "🎥 Video"
            : attachment_type === "location" || attachment_type === "contact"
            ? attachFallbackLabel(attachment_type, attachment_name)
            : "📎 Lampiran"
          : poll_id
          ? "📊 Polling"
          : "Pesan baru");

      // Set yang kena tag — exclude pengirim walau dia @all-in sendiri.
      const taggedSet = new Set<string>();
      if (mentions.all) {
        otherMemberIds.forEach((uid) => taggedSet.add(uid));
      }
      mentions.user_ids.forEach((uid) => {
        if (uid !== user.id) taggedSet.add(uid);
      });

      // Notif gaya WA (APK baru): 1 notif per grup, baris "Nama: pesan".
      const chatInfo: PushChat = {
        type: "group",
        id,
        name: groupName,
        avatarPath: (g as any)?.avatar_url ?? null,
        senderName: user.name,
        preview:
          previewFrom({
            content: text,
            attachment_type: attachment_url ? attachment_type ?? "file" : null,
            attachment_name,
            poll_id,
          }) || preview,
      };

      const tagged = Array.from(taggedSet);
      // Anggota yang membisukan grup → tidak dapat push pesan biasa.
      // Yang di-@mention tetap dapat (sama seperti WhatsApp).
      const muted = await mutedUserIds(otherMemberIds, "group", id);
      const normal = otherMemberIds.filter((uid) => !taggedSet.has(uid) && !muted.has(uid));

      if (tagged.length > 0) {
        await sendPushToUsers(tagged, {
          title: `${groupName} · Kamu disebut`,
          body: `${user.name}: ${preview}`,
          data: { type: "group_mention", groupId: id, url: `/group/${id}` },
          chat: { ...chatInfo, mention: true },
        });
      }
      if (normal.length > 0) {
        await sendPushToUsers(normal, {
          title: groupName,
          body: `${user.name}: ${preview}`,
          data: { type: "group", groupId: id, url: `/group/${id}` },
          chat: chatInfo,
        });
      }
    })().catch(() => {});
  }

  return NextResponse.json({
    success: true,
    // Fresh message baru dibuat → tidak mungkin ada reactions, langsung []
    message: { ...withPhoto, read_count: 0, reactions: [] },
    member_count: ids.length,
    member_ids: ids,
  });
});
