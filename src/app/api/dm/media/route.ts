import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { attachSignedUrls } from "@/lib/storage";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/dm/media?with=<userId> — media bersama (foto/video/gif) di DM (poin 13).
export const GET = withAuth(async (req, _ctx, user) => {
  const { searchParams } = new URL(req.url);
  const withId = searchParams.get("with");
  if (!withId || !UUID.test(withId)) {
    return NextResponse.json({ success: false, message: "Parameter 'with' tidak valid" }, { status: 400 });
  }

  // Hormatin "bersihkan obrolan" (poin 11).
  const { data: clr } = await supabaseAdmin
    .from("chat_cleared")
    .select("cleared_at")
    .eq("user_id", user.id)
    .eq("peer_type", "dm")
    .eq("peer_id", withId)
    .maybeSingle();
  const clearedAt = (clr as any)?.cleared_at ?? null;

  let q = supabaseAdmin
    .from("messages")
    .select("id, attachment_type, attachment_name, attachment_url, created_at")
    .or(
      `and(sender_id.eq.${user.id},receiver_id.eq.${withId}),` +
        `and(sender_id.eq.${withId},receiver_id.eq.${user.id})`
    )
    .not("attachment_url", "is", null)
    .in("attachment_type", ["image", "video", "gif"])
    .eq("is_deleted", false);
  if (clearedAt) q = q.gt("created_at", clearedAt);

  const { data, error } = await q.order("created_at", { ascending: false }).limit(120);
  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
  const signed = await attachSignedUrls((data ?? []) as any[]);
  return NextResponse.json({ success: true, media: signed });
});