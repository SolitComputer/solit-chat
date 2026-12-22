import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

// BATCH 4a — baca presence batch: ?userIds=a,b,c
// Return: { [userId]: last_seen_iso | null }.
// Tidak ikut nge-compute "online" di sini — biar client yang tentuin
// (now - last_seen ≤ 60s) → konsisten sama aturan di spec.
export const GET = withAuth(async (req, _ctx, _user) => {
  const { searchParams } = new URL(req.url);
  const raw = (searchParams.get("userIds") ?? "").trim();
  if (!raw) {
    return NextResponse.json({ success: true, presence: {} });
  }
  // Batasi jumlah id per request supaya nggak jadi load vector.
  const ids = Array.from(
    new Set(
      raw
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean)
    )
  ).slice(0, 200);
  if (ids.length === 0) {
    return NextResponse.json({ success: true, presence: {} });
  }

  const { data, error } = await supabaseAdmin
    .from("users")
    .select("id, last_seen")
    .in("id", ids);
  if (error) {
    return NextResponse.json(
      { success: false, message: error.message },
      { status: 500 }
    );
  }
  const out: Record<string, string | null> = {};
  (data ?? []).forEach((r: any) => {
    out[String(r.id)] = r.last_seen ?? null;
  });
  return NextResponse.json({ success: true, presence: out });
});
