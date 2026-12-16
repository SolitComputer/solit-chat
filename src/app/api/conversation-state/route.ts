import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Action = "pin" | "unpin" | "archive" | "unarchive";

// POST /api/conversation-state { peer_type, peer_id, action }
// Upsert state per-user untuk pin/arsip di sidebar. Tidak broadcast ke lawan.
export const POST = withAuth(async (req, _ctx, user) => {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }
  const peer_type = body?.peer_type;
  const peer_id = body?.peer_id;
  const action = body?.action as Action;
  if (peer_type !== "dm" && peer_type !== "group") {
    return NextResponse.json({ success: false, message: "peer_type tidak valid" }, { status: 400 });
  }
  if (typeof peer_id !== "string" || !UUID.test(peer_id)) {
    return NextResponse.json({ success: false, message: "peer_id tidak valid" }, { status: 400 });
  }
  if (!["pin", "unpin", "archive", "unarchive"].includes(action)) {
    return NextResponse.json({ success: false, message: "action tidak dikenal" }, { status: 400 });
  }

  const now = new Date().toISOString();

  // Ambil state yang sudah ada (biar field yang nggak disentuh aman).
  const { data: existing } = await supabaseAdmin
    .from("chat_conversation_states")
    .select("pinned_at, archived_at")
    .eq("user_id", user.id)
    .eq("peer_type", peer_type)
    .eq("peer_id", peer_id)
    .maybeSingle();

  const row: Record<string, any> = {
    user_id: user.id,
    peer_type,
    peer_id,
    pinned_at: existing?.pinned_at ?? null,
    archived_at: existing?.archived_at ?? null,
  };

  if (action === "pin") {
    row.pinned_at = now;
    row.archived_at = null; // pin otomatis keluarin dari arsip
  } else if (action === "unpin") {
    row.pinned_at = null;
  } else if (action === "archive") {
    row.archived_at = now;
    row.pinned_at = null; // arsip otomatis lepas pin
  } else if (action === "unarchive") {
    row.archived_at = null;
  }

  const { error } = await supabaseAdmin
    .from("chat_conversation_states")
    .upsert(row, { onConflict: "user_id,peer_type,peer_id" });
  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
  return NextResponse.json({
    success: true,
    state: { pinned_at: row.pinned_at, archived_at: row.archived_at },
  });
});
