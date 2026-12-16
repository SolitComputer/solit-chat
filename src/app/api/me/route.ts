import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

export const GET = withAuth(async (_req, _ctx, user) => {
  const { data } = await supabaseAdmin
    .from("users")
    .select("profile_photo_url")
    .eq("id", user.id)
    .maybeSingle();
  return NextResponse.json({
    success: true,
    user: {
      ...user,
      profile_photo_url: (data as any)?.profile_photo_url ?? null,
    },
  });
});
