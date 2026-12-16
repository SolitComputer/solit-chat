import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

// Daftar karyawan lain buat mulai DM.
export const GET = withAuth(async (_req, _ctx, user) => {
  const { data, error } = await supabaseAdmin
    .from("users")
    .select("id, name, role, profile_photo_url")
    .neq("id", user.id)
    .eq("is_active", true)
    .is("deleted_at", null)
    .order("name", { ascending: true });
  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
  return NextResponse.json({ success: true, users: data ?? [] });
});
