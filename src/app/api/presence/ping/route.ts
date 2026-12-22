import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

// BATCH 4a — Heartbeat presence.
// Client ping tiap ~30 detik. user.id SELALU dari sesi/JWT (withAuth),
// JANGAN pernah nerima id dari body — anti-spoof.
export const POST = withAuth(async (_req, _ctx, user) => {
  const { error } = await supabaseAdmin
    .from("users")
    .update({ last_seen: new Date().toISOString() })
    .eq("id", user.id);
  if (error) {
    return NextResponse.json(
      { ok: false, message: error.message },
      { status: 500 }
    );
  }
  return NextResponse.json({ ok: true });
});
