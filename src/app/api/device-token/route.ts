import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

// POST /api/device-token — simpan FCM device token milik user login.
// Body: { token: string, platform?: "android" | "ios" | "web" }
// Upsert onConflict "token" biar token yang pindah device/user otomatis
// di-reassign ke user terbaru.
export const POST = withAuth(async (req, _ctx, user) => {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }

  const token = typeof body?.token === "string" ? body.token.trim() : "";
  const platform =
    typeof body?.platform === "string" && body.platform ? body.platform : "android";

  if (!token) {
    return NextResponse.json({ success: false, message: "token wajib" }, { status: 400 });
  }

  const { error } = await supabaseAdmin.from("device_tokens").upsert(
    {
      user_id: user.id,
      token,
      platform,
      updated_at: new Date().toISOString(),
    },
    { onConflict: "token" }
  );

  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
  return NextResponse.json({ success: true });
});
