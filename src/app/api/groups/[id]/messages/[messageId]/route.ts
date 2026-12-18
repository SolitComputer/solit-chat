
import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isAdmin } from "@/lib/isAdmin";
import { EDIT_WINDOW_MS } from "@/lib/editWindow";
import { extractMentions } from "@/lib/mentions";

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

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function assertMember(groupId: string, userId: string) {
  const { data } = await supabaseAdmin
    .from("chat_group_members")
    .select("user_id")
    .eq("group_id", groupId)
    .eq("user_id", userId)
    .maybeSingle();
  return !!data;
}

async function loadMessage(gid: string, mid: string) {
  const { data } = await supabaseAdmin
    .from("group_messages")
    .select("id, group_id, sender_id, content, pinned_at, is_deleted, attachment_url, created_at")
    .eq("id", mid)
    .eq("group_id", gid)
    .maybeSingle();
  return data;
}

// PATCH — action: "edit" | "pin" | "unpin"
export const PATCH = withAuth(async (req, ctx, user) => {
  const { id, messageId } = (await ctx.params) as { id: string; messageId: string };
  if (!UUID.test(id) || !UUID.test(messageId)) {
    return NextResponse.json({ success: false, message: "ID tidak valid" }, { status: 400 });
  }
  if (!(await assertMember(id, user.id))) {
    return NextResponse.json({ success: false, message: "Bukan anggota grup" }, { status: 403 });
  }
  const msg = await loadMessage(id, messageId);
  if (!msg) {
    return NextResponse.json({ success: false, message: "Pesan tidak ditemukan" }, { status: 404 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }
  const action = body?.action;

  if (action === "edit") {
    if (msg.sender_id !== user.id && !isAdmin(user)) {
      return NextResponse.json(
        { success: false, message: "Hanya pengirim yang boleh mengedit" },
        { status: 403 }
      );
    }
    if (msg.is_deleted) {
      return NextResponse.json({ success: false, message: "Pesan sudah dihapus" }, { status: 400 });
    }
    if (msg.attachment_url) {
      return NextResponse.json(
        { success: false, message: "Pesan dengan lampiran tidak bisa diedit" },
        { status: 400 }
      );
    }
    if (Date.now() - new Date(msg.created_at).getTime() > EDIT_WINDOW_MS) {
      return NextResponse.json(
        { success: false, message: "Pesan hanya bisa diedit dalam 2 jam setelah dikirim" },
        { status: 400 }
      );
    }
    const content = typeof body?.content === "string" ? body.content.trim() : "";
    if (!content) return NextResponse.json({ success: false, message: "Pesan kosong" }, { status: 400 });
    if (content.length > 4000) {
      return NextResponse.json({ success: false, message: "Pesan terlalu panjang" }, { status: 400 });
    }
    // Reparse mention supaya kolom mentions_* tetap konsisten dengan teks baru.
    const directory = await memberDirectory(id);
    const mentions = extractMentions(content, directory);
    const { error } = await supabaseAdmin
      .from("group_messages")
      .update({
        content,
        edited_at: new Date().toISOString(),
        mentions_user_ids: mentions.user_ids.length > 0 ? mentions.user_ids : null,
        mentions_all: mentions.all,
      })
      .eq("id", messageId);
    if (error) return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  }

  if (action === "pin") {
    const { error } = await supabaseAdmin
      .from("group_messages")
      .update({ pinned_at: new Date().toISOString() })
      .eq("id", messageId);
    if (error) return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  }

  if (action === "unpin") {
    const { error } = await supabaseAdmin
      .from("group_messages")
      .update({ pinned_at: null })
      .eq("id", messageId);
    if (error) return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ success: false, message: "Action tidak dikenal" }, { status: 400 });
});

// DELETE — soft delete pesan grup. Pengirim atau admin.
export const DELETE = withAuth(async (_req, ctx, user) => {
  const { id, messageId } = (await ctx.params) as { id: string; messageId: string };
  if (!UUID.test(id) || !UUID.test(messageId)) {
    return NextResponse.json({ success: false, message: "ID tidak valid" }, { status: 400 });
  }
  if (!(await assertMember(id, user.id))) {
    return NextResponse.json({ success: false, message: "Bukan anggota grup" }, { status: 403 });
  }
  const msg = await loadMessage(id, messageId);
  if (!msg) {
    return NextResponse.json({ success: false, message: "Pesan tidak ditemukan" }, { status: 404 });
  }
  if (msg.sender_id !== user.id && !isAdmin(user)) {
    return NextResponse.json(
      { success: false, message: "Hanya pengirim yang boleh menghapus" },
      { status: 403 }
    );
  }
  const { error } = await supabaseAdmin
    .from("group_messages")
    .update({ is_deleted: true, pinned_at: null })
    .eq("id", messageId);
  if (error) return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
});
