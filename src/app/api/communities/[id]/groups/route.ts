import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { communityRole } from "@/lib/community";

export const runtime = "nodejs";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// POST /api/communities/[id]/groups — masukin grup existing ke komunitas.
// Body: { group_ids: string[] }. Cuma admin komunitas; hanya grup yang
// requester jadi anggotanya, belum punya komunitas, dan bukan announcement.
export const POST = withAuth(async (req, ctx, user) => {
  const { id } = (await ctx.params) as { id: string };
  if (!UUID.test(id)) {
    return NextResponse.json({ success: false, message: "ID komunitas tidak valid" }, { status: 400 });
  }
  const role = await communityRole(id, user.id);
  if (role !== "admin") {
    return NextResponse.json({ success: false, message: "Hanya admin komunitas yang bisa menambah grup" }, { status: 403 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }
  const groupIds: string[] = Array.isArray(body?.group_ids)
    ? body.group_ids.filter((x: any) => typeof x === "string" && UUID.test(x))
    : [];
  if (groupIds.length === 0) {
    return NextResponse.json({ success: false, message: "Pilih minimal 1 grup" }, { status: 400 });
  }

  // Grup yang requester anggotanya.
  const { data: memRows } = await supabaseAdmin
    .from("chat_group_members")
    .select("group_id")
    .eq("user_id", user.id)
    .in("group_id", groupIds);
  const myGroupIds = new Set((memRows ?? []).map((r: any) => r.group_id));

  // Hanya grup yang belum punya komunitas & bukan announcement.
  const { data: grpRows } = await supabaseAdmin
    .from("chat_groups")
    .select("id, community_id, is_announcement")
    .in("id", groupIds);
  const eligible = (grpRows ?? [])
    .filter((g: any) => myGroupIds.has(g.id) && !g.community_id && !g.is_announcement)
    .map((g: any) => g.id);
  if (eligible.length === 0) {
    return NextResponse.json({ success: false, message: "Tidak ada grup yang bisa ditambahkan" }, { status: 400 });
  }

  // 1. Tautkan grup ke komunitas.
  const { error: upErr } = await supabaseAdmin
    .from("chat_groups")
    .update({ community_id: id })
    .in("id", eligible);
  if (upErr) {
    return NextResponse.json({ success: false, message: upErr.message }, { status: 500 });
  }

  // 2. Anggota grup2 itu → jadi anggota komunitas.
  const { data: allMembers } = await supabaseAdmin
    .from("chat_group_members")
    .select("user_id")
    .in("group_id", eligible);
  const memberIds = Array.from(new Set((allMembers ?? []).map((m: any) => m.user_id)));
  if (memberIds.length > 0) {
    await supabaseAdmin
      .from("chat_community_members")
      .upsert(
        memberIds.map((uid) => ({ community_id: id, user_id: uid, role: "member" })),
        { onConflict: "community_id,user_id", ignoreDuplicates: true }
      );

    // 3. Masukin mereka ke grup Pengumuman (insert yang belum ada aja).
    const { data: ann } = await supabaseAdmin
      .from("chat_groups")
      .select("id")
      .eq("community_id", id)
      .eq("is_announcement", true)
      .maybeSingle();
    if ((ann as any)?.id) {
      const annId = (ann as any).id;
      const { data: existing } = await supabaseAdmin
        .from("chat_group_members")
        .select("user_id")
        .eq("group_id", annId)
        .in("user_id", memberIds);
      const have = new Set((existing ?? []).map((m: any) => m.user_id));
      const toAdd = memberIds.filter((uid) => !have.has(uid));
      if (toAdd.length > 0) {
        await supabaseAdmin
          .from("chat_group_members")
          .insert(toAdd.map((uid) => ({ group_id: annId, user_id: uid, role: "member", added_by: user.id })));
      }
    }
  }

  return NextResponse.json({ success: true, added: eligible.length });
});