import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MAX_EMOJI_LEN = 32;

async function loadMessage(id: string) {
  const { data } = await supabaseAdmin
    .from("messages")
    .select("id, sender_id, receiver_id, is_deleted")
    .eq("id", id)
    .maybeSingle();
  return data;
}

function isParticipant(msg: any, userId: string) {
  return msg.sender_id === userId || msg.receiver_id === userId;
}

// POST /api/dm/[id]/reactions — toggle reaction DM
// Body: { emoji: string }
// [id] = message id (pattern konsisten dengan /api/dm/[id]/route.ts)
export const POST = withAuth(async (req, ctx, user) => {
  const { id } = (await ctx.params) as { id: string };
  if (!UUID.test(id)) {
    return NextResponse.json({ success: false, message: "ID tidak valid" }, { status: 400 });
  }
  const msg = await loadMessage(id);
  if (!msg) {
    return NextResponse.json({ success: false, message: "Pesan tidak ditemukan" }, { status: 404 });
  }
  if (!isParticipant(msg, user.id)) {
    return NextResponse.json({ success: false, message: "Bukan percakapan kamu" }, { status: 403 });
  }
  if (msg.is_deleted) {
    return NextResponse.json(
      { success: false, message: "Pesan sudah dihapus — tidak bisa di-react" },
      { status: 400 }
    );
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }
  const emoji = typeof body?.emoji === "string" ? body.emoji.trim() : "";
  if (!emoji || emoji.length > MAX_EMOJI_LEN) {
    return NextResponse.json({ success: false, message: "Emoji tidak valid" }, { status: 400 });
  }

  const { data: existing } = await supabaseAdmin
    .from("dm_message_reactions")
    .select("id, emoji")
    .eq("message_id", id)
    .eq("user_id", user.id)
    .maybeSingle();

  let action: "added" | "removed" | "changed" = "added";
  let currentEmoji: string | null = emoji;

  if (existing) {
    if (existing.emoji === emoji) {
      const { error } = await supabaseAdmin
        .from("dm_message_reactions")
        .delete()
        .eq("id", existing.id);
      if (error) {
        return NextResponse.json({ success: false, message: error.message }, { status: 500 });
      }
      action = "removed";
      currentEmoji = null;
    } else {
      const { error } = await supabaseAdmin
        .from("dm_message_reactions")
        .update({ emoji, created_at: new Date().toISOString() })
        .eq("id", existing.id);
      if (error) {
        return NextResponse.json({ success: false, message: error.message }, { status: 500 });
      }
      action = "changed";
    }
  } else {
    const { error } = await supabaseAdmin
      .from("dm_message_reactions")
      .insert({ message_id: id, user_id: user.id, emoji });
    if (error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    }
    action = "added";
  }

  return NextResponse.json({
    success: true,
    action,
    emoji: currentEmoji,
  });
});