import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { isAdmin } from "@/lib/isAdmin";
import { EDIT_WINDOW_MS } from "@/lib/editWindow";
export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function loadMessage(id: string) {
  const { data } = await supabaseAdmin
    .from("messages")
    .select("id, sender_id, receiver_id, content, pinned_at, is_deleted, attachment_url, created_at")
    .eq("id", id)
    .maybeSingle();
  return data;
}

function isParticipant(msg: any, userId: string) {
  return msg.sender_id === userId || msg.receiver_id === userId;
}

// PATCH /api/dm/[id] — action: "edit" | "pin" | "unpin"
export const PATCH = withAuth(async (req, ctx, user) => {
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
      return NextResponse.json(
        { success: false, message: "Pesan sudah dihapus" },
        { status: 400 }
      );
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
    if (!content) {
      return NextResponse.json({ success: false, message: "Pesan kosong" }, { status: 400 });
    }
    if (content.length > 4000) {
      return NextResponse.json({ success: false, message: "Pesan terlalu panjang" }, { status: 400 });
    }
    const { error } = await supabaseAdmin
      .from("messages")
      .update({ content, edited_at: new Date().toISOString() })
      .eq("id", id);
    if (error) return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  }

  if (action === "pin") {
    const { error } = await supabaseAdmin
      .from("messages")
      .update({ pinned_at: new Date().toISOString() })
      .eq("id", id);
    if (error) return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  }

  if (action === "unpin") {
    const { error } = await supabaseAdmin
      .from("messages")
      .update({ pinned_at: null })
      .eq("id", id);
    if (error) return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    return NextResponse.json({ success: true });
  }

  return NextResponse.json({ success: false, message: "Action tidak dikenal" }, { status: 400 });
});

// DELETE /api/dm/[id] — soft delete (is_deleted=true). Pengirim atau admin.
export const DELETE = withAuth(async (_req, ctx, user) => {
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
  if (msg.sender_id !== user.id && !isAdmin(user)) {
    return NextResponse.json(
      { success: false, message: "Hanya pengirim yang boleh menghapus" },
      { status: 403 }
    );
  }
  const { error } = await supabaseAdmin
    .from("messages")
    .update({ is_deleted: true, pinned_at: null })
    .eq("id", id);
  if (error) return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  return NextResponse.json({ success: true });
});
