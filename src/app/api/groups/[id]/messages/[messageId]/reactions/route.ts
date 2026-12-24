import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Batas panjang emoji: 32 char cukup buat semua compound emoji (misal "👨‍👩‍👧‍👦").
// Lebih dari itu dianggap bukan emoji → tolak biar nggak di-abuse jadi teks.
const MAX_EMOJI_LEN = 32;

async function assertMember(groupId: string, userId: string) {
  const { data } = await supabaseAdmin
    .from("chat_group_members")
    .select("user_id")
    .eq("group_id", groupId)
    .eq("user_id", userId)
    .maybeSingle();
  return !!data;
}

async function loadMessageInGroup(groupId: string, messageId: string) {
  const { data } = await supabaseAdmin
    .from("group_messages")
    .select("id, is_deleted")
    .eq("id", messageId)
    .eq("group_id", groupId)
    .maybeSingle();
  return data;
}

// POST — toggle reaction grup
// Body: { emoji: string }
// Rules:
//   - Klik emoji yang SAMA dengan existing → hapus (toggle off)
//   - Klik emoji BERBEDA dari existing → ganti emoji sebelumnya
//   - Belum ada reaction → insert baru
export const POST = withAuth(async (req, ctx, user) => {
  const { id, messageId } = (await ctx.params) as { id: string; messageId: string };
  if (!UUID.test(id) || !UUID.test(messageId)) {
    return NextResponse.json({ success: false, message: "ID tidak valid" }, { status: 400 });
  }
  if (!(await assertMember(id, user.id))) {
    return NextResponse.json({ success: false, message: "Bukan anggota grup" }, { status: 403 });
  }
  const msg = await loadMessageInGroup(id, messageId);
  if (!msg) {
    return NextResponse.json({ success: false, message: "Pesan tidak ditemukan" }, { status: 404 });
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

  // Cek existing reaction user ini di pesan ini
  const { data: existing } = await supabaseAdmin
    .from("group_message_reactions")
    .select("id, emoji")
    .eq("message_id", messageId)
    .eq("user_id", user.id)
    .maybeSingle();

  let action: "added" | "removed" | "changed" = "added";
  let currentEmoji: string | null = emoji;

  if (existing) {
    if (existing.emoji === emoji) {
      // Toggle off — hapus reaction
      const { error } = await supabaseAdmin
        .from("group_message_reactions")
        .delete()
        .eq("id", existing.id);
      if (error) {
        return NextResponse.json({ success: false, message: error.message }, { status: 500 });
      }
      action = "removed";
      currentEmoji = null;
    } else {
      // Ganti emoji
      const { error } = await supabaseAdmin
        .from("group_message_reactions")
        .update({ emoji, created_at: new Date().toISOString() })
        .eq("id", existing.id);
      if (error) {
        return NextResponse.json({ success: false, message: error.message }, { status: 500 });
      }
      action = "changed";
    }
  } else {
    // Insert baru
    const { error } = await supabaseAdmin
      .from("group_message_reactions")
      .insert({ message_id: messageId, user_id: user.id, emoji });
    if (error) {
      return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    }
    action = "added";
  }

  return NextResponse.json({
    success: true,
    action,          // "added" | "removed" | "changed"
    emoji: currentEmoji, // emoji aktif setelah operasi (null kalau removed)
  });
});