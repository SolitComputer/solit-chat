import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { NATIVE_NOTIF_STYLE } from "@/lib/push";

export const runtime = "nodejs";

// POST /api/device-token — simpan FCM device token milik user login.
// Body: { token: string, platform?: "android" | "ios" | "web", notif_style?: "native_v1" }
// notif_style cuma dikirim APK baru (notif chat dirakit sendiri). APK lama → null.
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

  const notifStyle = body?.notif_style === NATIVE_NOTIF_STYLE ? NATIVE_NOTIF_STYLE : null;
  const row = {
    user_id: user.id,
    token,
    platform,
    updated_at: new Date().toISOString(),
  };

  let { error } = await supabaseAdmin
    .from("device_tokens")
    .upsert({ ...row, notif_style: notifStyle }, { onConflict: "token" });
  // Kolom notif_style belum dimigrasi → simpan token tanpa kolom itu (push tetap
  // jalan format lama). Jangan sampai user jadi tidak dapat notif sama sekali.
  if (error && /notif_style/i.test(error.message)) {
    ({ error } = await supabaseAdmin.from("device_tokens").upsert(row, { onConflict: "token" }));
  }

  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
  return NextResponse.json({ success: true });
});
