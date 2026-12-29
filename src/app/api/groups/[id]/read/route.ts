import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { clearMarkedUnread } from "@/lib/convState";
import { sendChatReadSync } from "@/lib/push";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// POST /api/groups/[id]/read — tandai semua pesan grup sudah dibaca user ini.
export const POST = withAuth(async (_req, ctx, user) => {
  const { id } = (await ctx.params) as { id: string };
  if (!UUID.test(id)) {
    return NextResponse.json({ success: false, message: "ID grup tidak valid" }, { status: 400 });
  }
  const { data: member } = await supabaseAdmin
    .from("chat_group_members")
    .select("user_id")
    .eq("group_id", id)
    .eq("user_id", user.id)
    .maybeSingle();
  if (!member) {
    return NextResponse.json({ success: false, message: "Bukan anggota grup" }, { status: 403 });
  }

  // Buka grup = hapus tanda "belum dibaca" manual (kalau ada).
  void clearMarkedUnread(user.id, "group", id);

  // Ada pesan orang lain yang belum dibaca sebelum ini? (buat sinkron notif HP, poin 8)
  const { data: prevRead } = await supabaseAdmin
    .from("chat_group_last_read")
    .select("last_read_at")
    .eq("user_id", user.id)
    .eq("group_id", id)
    .maybeSingle();
  let unreadQ = supabaseAdmin
    .from("group_messages")
    .select("id")
    .eq("group_id", id)
    .neq("sender_id", user.id)
    .limit(1);
  if ((prevRead as any)?.last_read_at) unreadQ = unreadQ.gt("created_at", (prevRead as any).last_read_at);
  const { data: hadUnread } = await unreadQ;

  const now = new Date().toISOString();
  const { error: lrErr } = await supabaseAdmin
    .from("chat_group_last_read")
    .upsert(
      { user_id: user.id, group_id: id, last_read_at: now },
      { onConflict: "user_id,group_id" }
    );
  if (lrErr) {
    return NextResponse.json({ success: false, message: lrErr.message }, { status: 500 });
  }

  const { data: msgs } = await supabaseAdmin
    .from("group_messages")
    .select("id")
    .eq("group_id", id)
    .neq("sender_id", user.id);

  if (msgs && msgs.length > 0) {
    const rows = msgs.map((m: any) => ({
      message_id: m.id,
      user_id: user.id,
      group_id: id,
      read_at: now,
    }));
    const { error: rErr } = await supabaseAdmin
      .from("group_message_reads")
      .upsert(rows, { onConflict: "message_id,user_id", ignoreDuplicates: true });
    if (rErr) {
      return NextResponse.json({ success: false, message: rErr.message }, { status: 500 });
    }
  }

  // Dibaca di perangkat mana pun → notif grup ini di HP ikut hilang.
  if (hadUnread && hadUnread.length > 0) void sendChatReadSync(user.id, "group", id);

  return NextResponse.json({ success: true });
});
