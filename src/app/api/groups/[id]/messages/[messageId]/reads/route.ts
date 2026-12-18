import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/groups/[id]/messages/[messageId]/reads
// Siapa yang sudah/belum baca pesan ini. Hanya pengirim pesan yang boleh lihat.
export const GET = withAuth(async (_req, ctx, user) => {
  const { id, messageId } = (await ctx.params) as { id: string; messageId: string };
  if (!UUID.test(id) || !UUID.test(messageId)) {
    return NextResponse.json({ success: false, message: "ID tidak valid" }, { status: 400 });
  }

  // Pesan harus ada di grup ini
  const { data: msg } = await supabaseAdmin
    .from("group_messages")
    .select("id, group_id, sender_id, created_at")
    .eq("id", messageId)
    .eq("group_id", id)
    .maybeSingle();
  if (!msg) {
    return NextResponse.json({ success: false, message: "Pesan tidak ditemukan" }, { status: 404 });
  }
  // Hanya pengirim yang boleh lihat info baca pesannya sendiri (ala WA).
  if (msg.sender_id !== user.id) {
    return NextResponse.json({ success: false, message: "Tidak diizinkan" }, { status: 403 });
  }

  // Anggota grup selain pengirim
  const { data: mem } = await supabaseAdmin
    .from("chat_group_members")
    .select("user_id")
    .eq("group_id", id);
  const memberIds = (mem ?? [])
    .map((r: any) => r.user_id)
    .filter((uid: string) => uid !== user.id);

  // Siapa yang sudah baca pesan ini + kapan
  const { data: reads } = await supabaseAdmin
    .from("group_message_reads")
    .select("user_id, read_at")
    .eq("message_id", messageId);
  const readMap = new Map<string, string>();
  (reads ?? []).forEach((r: any) => {
    if (r.user_id !== user.id) readMap.set(r.user_id, r.read_at);
  });

  // Info user (nama + foto)
  const { data: users } =
    memberIds.length > 0
      ? await supabaseAdmin
          .from("users")
          .select("id, name, profile_photo_url")
          .in("id", memberIds)
      : { data: [] as any[] };
  const uMap = new Map<string, any>();
  (users ?? []).forEach((u: any) => uMap.set(u.id, u));

  const dibaca_oleh = memberIds
    .filter((uid: string) => readMap.has(uid))
    .map((uid: string) => ({
      user_id: uid,
      name: uMap.get(uid)?.name ?? "—",
      profile_photo_url: uMap.get(uid)?.profile_photo_url ?? null,
      read_at: readMap.get(uid) ?? null,
    }))
    .sort((a, b) => (b.read_at ?? "").localeCompare(a.read_at ?? ""));

  const belum_dibaca = memberIds
    .filter((uid: string) => !readMap.has(uid))
    .map((uid: string) => ({
      user_id: uid,
      name: uMap.get(uid)?.name ?? "—",
      profile_photo_url: uMap.get(uid)?.profile_photo_url ?? null,
    }))
    .sort((a, b) => a.name.localeCompare(b.name));

  return NextResponse.json({ success: true, dibaca_oleh, belum_dibaca });
});