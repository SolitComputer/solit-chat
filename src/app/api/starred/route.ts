import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { attachFallbackLabel } from "@/lib/shareAttach";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIGRATION_HINT =
  "Fitur ini butuh migrasi DB (migrations/2026-12-28_starred.sql). Minta admin menjalankannya dulu.";

function isMissingTable(msg: string | undefined): boolean {
  return !!msg && /relation|does not exist|schema cache|chat_starred_messages/i.test(msg);
}

function previewOf(m: any): string {
  if (m.is_deleted) return "🚫 Pesan dihapus";
  const t = (m.content ?? "").trim();
  if (t) return t.slice(0, 300);
  if (Array.isArray(m.attachments) && m.attachments.length > 0) return `📷 ${m.attachments.length} Foto`;
  if (m.poll_id) return "📊 Polling";
  const at = m.attachment_type;
  if (at === "image") return "📷 Foto";
  if (at === "video") return "🎬 Video";
  if (at === "video_note") return "📹 Pesan Kamera";
  if (at === "gif") return "🖼️ GIF";
  if (at === "voice") return "🎙️ Pesan Suara";
  if (at) return attachFallbackLabel(at, m.attachment_name);
  return "...";
}

// GET /api/starred — daftar Pesan Berbintang milik user (terbaru dibintangi dulu).
// Pesan yang sudah dihapus / grup yang sudah ditinggal / sebelum "Bersihkan Obrolan" disembunyikan.
export const GET = withAuth(async (_req, _ctx, user) => {
  const { data: stars, error } = await supabaseAdmin
    .from("chat_starred_messages")
    .select("message_type, message_id, created_at")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(300);
  if (error) {
    return NextResponse.json(
      { success: false, message: isMissingTable(error.message) ? MIGRATION_HINT : error.message },
      { status: 500 }
    );
  }
  const dmIds = (stars ?? []).filter((s: any) => s.message_type === "dm").map((s: any) => s.message_id);
  const grIds = (stars ?? []).filter((s: any) => s.message_type === "group").map((s: any) => s.message_id);

  const MSG_FIELDS = "id, sender_id, content, is_deleted, created_at, attachment_type, attachment_name, poll_id, attachments";
  const [dmRes, grRes, memRes, clrRes] = await Promise.all([
    dmIds.length
      ? supabaseAdmin.from("messages").select(`${MSG_FIELDS}, receiver_id`).in("id", dmIds)
      : Promise.resolve({ data: [] as any[] }),
    grIds.length
      ? supabaseAdmin.from("group_messages").select(`${MSG_FIELDS}, group_id, sender_name`).in("id", grIds)
      : Promise.resolve({ data: [] as any[] }),
    supabaseAdmin.from("chat_group_members").select("group_id").eq("user_id", user.id),
    supabaseAdmin.from("chat_cleared").select("peer_type, peer_id, cleared_at").eq("user_id", user.id),
  ]);
  const myGroups = new Set((memRes.data ?? []).map((r: any) => r.group_id as string));
  const cleared = new Map<string, number>();
  (clrRes.data ?? []).forEach((r: any) => cleared.set(`${r.peer_type}:${r.peer_id}`, new Date(r.cleared_at).getTime()));
  const visible = (key: string, createdAt: string) => {
    const c = cleared.get(key);
    return !c || new Date(createdAt).getTime() > c;
  };

  const dmMap = new Map<string, any>();
  ((dmRes.data ?? []) as any[]).forEach((m) => {
    if (m.is_deleted) return;
    if (m.sender_id !== user.id && m.receiver_id !== user.id) return;
    const peer = m.sender_id === user.id ? m.receiver_id : m.sender_id;
    if (!visible(`dm:${peer}`, m.created_at)) return;
    dmMap.set(m.id, { ...m, peer });
  });
  const grMap = new Map<string, any>();
  ((grRes.data ?? []) as any[]).forEach((m) => {
    if (m.is_deleted || !myGroups.has(m.group_id)) return;
    if (!visible(`group:${m.group_id}`, m.created_at)) return;
    grMap.set(m.id, m);
  });

  // Nama: user (pengirim + lawan DM) & grup
  const uids = new Set<string>();
  dmMap.forEach((m) => {
    uids.add(m.sender_id);
    uids.add(m.peer);
  });
  const gids = new Set<string>();
  grMap.forEach((m) => gids.add(m.group_id));
  const [uRes, gRes] = await Promise.all([
    uids.size ? supabaseAdmin.from("users").select("id, name").in("id", Array.from(uids)) : Promise.resolve({ data: [] as any[] }),
    gids.size ? supabaseAdmin.from("chat_groups").select("id, name").in("id", Array.from(gids)) : Promise.resolve({ data: [] as any[] }),
  ]);
  const uName = new Map<string, string>();
  (uRes.data ?? []).forEach((u: any) => uName.set(u.id, u.name ?? "Pengguna"));
  const gName = new Map<string, string>();
  (gRes.data ?? []).forEach((g: any) => gName.set(g.id, g.name ?? "Grup"));

  const items: any[] = [];
  for (const s of (stars ?? []) as any[]) {
    if (s.message_type === "dm") {
      const m = dmMap.get(s.message_id);
      if (!m) continue;
      items.push({
        message_type: "dm",
        id: m.id,
        peer_id: m.peer,
        peer_name: m.peer === user.id ? `${user.name} (Anda)` : uName.get(m.peer) ?? "Pengguna",
        sender_id: m.sender_id,
        sender_name: m.sender_id === user.id ? "Anda" : uName.get(m.sender_id) ?? "Pengguna",
        preview: previewOf(m),
        created_at: m.created_at,
        starred_at: s.created_at,
      });
    } else {
      const m = grMap.get(s.message_id);
      if (!m) continue;
      items.push({
        message_type: "group",
        id: m.id,
        peer_id: m.group_id,
        peer_name: gName.get(m.group_id) ?? "Grup",
        sender_id: m.sender_id,
        sender_name: m.sender_id === user.id ? "Anda" : m.sender_name ?? "Pengguna",
        preview: previewOf(m),
        created_at: m.created_at,
        starred_at: s.created_at,
      });
    }
  }
  return NextResponse.json({ success: true, items });
});

// POST /api/starred { message_type: "dm"|"group", message_ids: string[], starred: boolean }
// Beri / hapus bintang (bisa banyak sekaligus dari mode pilih). Per-user, tanpa broadcast.
export const POST = withAuth(async (req, _ctx, user) => {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }
  const type = body?.message_type;
  if (type !== "dm" && type !== "group") {
    return NextResponse.json({ success: false, message: "message_type tidak valid" }, { status: 400 });
  }
  const ids: string[] = Array.isArray(body?.message_ids)
    ? Array.from(new Set((body.message_ids as unknown[]).filter((x): x is string => typeof x === "string" && UUID.test(x)))).slice(0, 100)
    : [];
  if (ids.length === 0) {
    return NextResponse.json({ success: false, message: "message_ids kosong" }, { status: 400 });
  }
  const starred = body?.starred === true;

  if (!starred) {
    const { error } = await supabaseAdmin
      .from("chat_starred_messages")
      .delete()
      .eq("user_id", user.id)
      .eq("message_type", type)
      .in("message_id", ids);
    if (error) {
      return NextResponse.json(
        { success: false, message: isMissingTable(error.message) ? MIGRATION_HINT : error.message },
        { status: 500 }
      );
    }
    return NextResponse.json({ success: true, message_ids: ids, starred: false });
  }

  // Beri bintang → pastikan user memang boleh lihat pesan itu.
  let allowed: string[] = [];
  if (type === "dm") {
    const { data } = await supabaseAdmin
      .from("messages")
      .select("id, sender_id, receiver_id, is_deleted")
      .in("id", ids);
    allowed = ((data ?? []) as any[])
      .filter((m) => !m.is_deleted && (m.sender_id === user.id || m.receiver_id === user.id))
      .map((m) => m.id);
  } else {
    const [{ data: msgs }, { data: mem }] = await Promise.all([
      supabaseAdmin.from("group_messages").select("id, group_id, is_deleted").in("id", ids),
      supabaseAdmin.from("chat_group_members").select("group_id").eq("user_id", user.id),
    ]);
    const mine = new Set(((mem ?? []) as any[]).map((r) => r.group_id));
    allowed = ((msgs ?? []) as any[]).filter((m) => !m.is_deleted && mine.has(m.group_id)).map((m) => m.id);
  }
  if (allowed.length === 0) {
    return NextResponse.json({ success: false, message: "Pesan tidak ditemukan" }, { status: 404 });
  }
  const { error } = await supabaseAdmin
    .from("chat_starred_messages")
    .upsert(
      allowed.map((id) => ({ user_id: user.id, message_type: type, message_id: id })),
      { onConflict: "user_id,message_type,message_id", ignoreDuplicates: true }
    );
  if (error) {
    return NextResponse.json(
      { success: false, message: isMissingTable(error.message) ? MIGRATION_HINT : error.message },
      { status: 500 }
    );
  }
  return NextResponse.json({ success: true, message_ids: allowed, starred: true });
});
