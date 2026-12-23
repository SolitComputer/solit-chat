import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { communityRole } from "@/lib/community";

export const runtime = "nodejs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/communities/[id] — detail + daftar grup di dalamnya.
export const GET = withAuth(async (_req, ctx, user) => {
  const { id } = (await ctx.params) as { id: string };
  if (!UUID.test(id)) {
    return NextResponse.json({ success: false, message: "ID komunitas tidak valid" }, { status: 400 });
  }
  const myRole = await communityRole(id, user.id);
  if (!myRole) {
    return NextResponse.json({ success: false, message: "Bukan anggota komunitas" }, { status: 403 });
  }

  const { data: comm, error } = await supabaseAdmin
    .from("chat_communities")
    .select("id,name,avatar_url,created_by,created_at")
    .eq("id", id)
    .maybeSingle();
  if (error || !comm) {
    return NextResponse.json({ success: false, message: "Komunitas tidak ditemukan" }, { status: 404 });
  }

  // Grup di komunitas ini — Pengumuman paling atas.
  const { data: groups } = await supabaseAdmin
    .from("chat_groups")
    .select("id,name,avatar_url,is_announcement,created_at")
    .eq("community_id", id)
    .order("is_announcement", { ascending: false })
    .order("created_at", { ascending: true });

  // Grup mana yang user udah join (buat "Grup Anda" vs "bisa diikuti").
  const gids = (groups ?? []).map((g: any) => g.id);
  const joinedRole = new Map<string, string>();
  const myPending = new Set<string>();
  const pendingCount = new Map<string, number>();
  if (gids.length > 0) {
    const { data: mem } = await supabaseAdmin
      .from("chat_group_members")
      .select("group_id, role")
      .eq("user_id", user.id)
      .in("group_id", gids);
    (mem ?? []).forEach((m: any) => joinedRole.set(m.group_id, m.role));

    // Permintaan pending milik user ini (buat tombol "Menunggu persetujuan").
    const { data: myReq } = await supabaseAdmin
      .from("chat_group_join_requests")
      .select("group_id")
      .eq("user_id", user.id)
      .eq("status", "pending")
      .in("group_id", gids);
    (myReq ?? []).forEach((r: any) => myPending.add(r.group_id));

    // Jumlah pending per grup (buat badge admin).
    const { data: allReq } = await supabaseAdmin
      .from("chat_group_join_requests")
      .select("group_id")
      .eq("status", "pending")
      .in("group_id", gids);
    (allReq ?? []).forEach((r: any) => pendingCount.set(r.group_id, (pendingCount.get(r.group_id) ?? 0) + 1));
  }
  const isCommAdmin = myRole === "admin";
  const groupList = (groups ?? []).map((g: any) => {
    const canManage = isCommAdmin || joinedRole.get(g.id) === "owner";
    return {
      ...g,
      joined: joinedRole.has(g.id),
      my_request: myPending.has(g.id) ? "pending" : null,
      can_manage: canManage,
      pending_count: canManage ? pendingCount.get(g.id) ?? 0 : 0,
    };
  });

  return NextResponse.json({
    success: true,
    community: { ...comm, my_role: myRole, is_admin: myRole === "admin" },
    groups: groupList,
  });
});