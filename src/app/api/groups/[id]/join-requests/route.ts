import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { canManageGroup } from "@/lib/community";
import { recordMemberEvents } from "@/lib/groupEvents";

export const runtime = "nodejs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/groups/[id]/join-requests — daftar permintaan pending (admin/owner).
export const GET = withAuth(async (_req, ctx, user) => {
  const { id } = (await ctx.params) as { id: string };
  if (!UUID.test(id)) {
    return NextResponse.json({ success: false, message: "ID grup tidak valid" }, { status: 400 });
  }
  if (!(await canManageGroup(id, user.id))) {
    return NextResponse.json({ success: false, message: "Tidak punya akses" }, { status: 403 });
  }
  const { data: reqs } = await supabaseAdmin
    .from("chat_group_join_requests")
    .select("id, user_id, created_at")
    .eq("group_id", id)
    .eq("status", "pending")
    .order("created_at", { ascending: true });
  const uids = (reqs ?? []).map((r: any) => r.user_id);
  const umap = new Map<string, any>();
  if (uids.length > 0) {
    const { data: users } = await supabaseAdmin
      .from("users")
      .select("id, name, role, profile_photo_url")
      .in("id", uids);
    (users ?? []).forEach((u: any) => umap.set(u.id, u));
  }
  const requests = (reqs ?? []).map((r: any) => ({
    id: r.id,
    created_at: r.created_at,
    user: umap.get(r.user_id) ?? { id: r.user_id, name: "User", role: "", profile_photo_url: null },
  }));
  return NextResponse.json({ success: true, requests });
});

// POST /api/groups/[id]/join-requests — ACC/tolak. Body: { request_id, action: "approve"|"reject" }
export const POST = withAuth(async (req, ctx, user) => {
  const { id } = (await ctx.params) as { id: string };
  if (!UUID.test(id)) {
    return NextResponse.json({ success: false, message: "ID grup tidak valid" }, { status: 400 });
  }
  if (!(await canManageGroup(id, user.id))) {
    return NextResponse.json({ success: false, message: "Tidak punya akses" }, { status: 403 });
  }
  let body: any;
  try { body = await req.json(); } catch { return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 }); }
  const requestId = typeof body?.request_id === "string" ? body.request_id : "";
  const action = body?.action === "approve" ? "approve" : body?.action === "reject" ? "reject" : null;
  if (!UUID.test(requestId) || !action) {
    return NextResponse.json({ success: false, message: "Parameter tidak valid" }, { status: 400 });
  }

  const { data: jr } = await supabaseAdmin
    .from("chat_group_join_requests")
    .select("id, group_id, user_id, status")
    .eq("id", requestId)
    .eq("group_id", id)
    .maybeSingle();
  if (!jr || (jr as any).status !== "pending") {
    return NextResponse.json({ success: false, message: "Permintaan tidak ditemukan" }, { status: 404 });
  }

  if (action === "approve") {
    const { data: exist } = await supabaseAdmin
      .from("chat_group_members")
      .select("user_id")
      .eq("group_id", id)
      .eq("user_id", (jr as any).user_id)
      .maybeSingle();
    if (!exist) {
      const { error: insErr } = await supabaseAdmin
        .from("chat_group_members")
        .insert({ group_id: id, user_id: (jr as any).user_id, role: "member", added_by: user.id });
      if (insErr) {
        return NextResponse.json({ success: false, message: insErr.message }, { status: 500 });
      }
      // Pesan sistem "X menambahkan Y" (yang meng-ACC = aktor).
      await recordMemberEvents(id, user, "member_added", [(jr as any).user_id]);
    }
  }

  await supabaseAdmin
    .from("chat_group_join_requests")
    .update({ status: action === "approve" ? "approved" : "rejected", decided_at: new Date().toISOString(), decided_by: user.id })
    .eq("id", requestId);

  if (action === "approve") {
    // Daftar anggota (termasuk yang baru masuk) → client kirim sinyal realtime
    // ke room grup + inbox tiap anggota (pola broadcast client-side).
    const { data: mem } = await supabaseAdmin.from("chat_group_members").select("user_id").eq("group_id", id);
    return NextResponse.json({
      success: true,
      by: user.id,
      member_ids: ((mem ?? []) as any[]).map((m) => m.user_id as string),
    });
  }
  return NextResponse.json({ success: true });
});