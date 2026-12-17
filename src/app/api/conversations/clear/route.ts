import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// POST /api/conversations/clear — tandai "bersihkan obrolan" untuk user ini (per-user).
// Body: { peer_type: "dm" | "group", peer_id: <uuid> }
export const POST = withAuth(async (req, _ctx, user) => {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }
  const peerType = body?.peer_type;
  const peerId = body?.peer_id;
  if (
    (peerType !== "dm" && peerType !== "group") ||
    typeof peerId !== "string" ||
    !UUID.test(peerId)
  ) {
    return NextResponse.json({ success: false, message: "Parameter tidak valid" }, { status: 400 });
  }

  const { error } = await supabaseAdmin.from("chat_cleared").upsert(
    {
      user_id: user.id,
      peer_type: peerType,
      peer_id: peerId,
      cleared_at: new Date().toISOString(),
    },
    { onConflict: "user_id,peer_type,peer_id" }
  );
  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
  return NextResponse.json({ success: true });
});