import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

// GET /api/communities — daftar komunitas yang user ikuti.
export const GET = withAuth(async (_req, _ctx, user) => {
  const { data: mem, error } = await supabaseAdmin
    .from("chat_community_members")
    .select("community_id, role, chat_communities!inner(id,name,avatar_url,created_by,created_at)")
    .eq("user_id", user.id);
  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
  const rows = (mem ?? []).map((r: any) => ({ ...r.chat_communities, my_role: r.role }));

  // Jumlah grup + pending join-request per komunitas.
  const ids = rows.map((c: any) => c.id);
  const counts = new Map<string, number>();
  const groupToComm = new Map<string, string>();
  const allGroupIds: string[] = [];
  if (ids.length > 0) {
    const { data: grps } = await supabaseAdmin
      .from("chat_groups")
      .select("id, community_id")
      .in("community_id", ids);
    (grps ?? []).forEach((g: any) => {
      if (g.community_id) {
        counts.set(g.community_id, (counts.get(g.community_id) ?? 0) + 1);
        groupToComm.set(g.id, g.community_id);
        allGroupIds.push(g.id);
      }
    });
  }

  // Pending join-request per komunitas — cuma grup yang user bisa kelola
  // (admin komunitas → semua grup; selain itu → grup yang user owner-nya).
  const pendingByComm = new Map<string, number>();
  if (allGroupIds.length > 0) {
    const adminCommIds = new Set(rows.filter((c: any) => c.my_role === "admin").map((c: any) => c.id));
    const manageable = new Set<string>();
    allGroupIds.forEach((gid) => {
      const cid = groupToComm.get(gid);
      if (cid && adminCommIds.has(cid)) manageable.add(gid);
    });
    const { data: owned } = await supabaseAdmin
      .from("chat_group_members")
      .select("group_id")
      .eq("user_id", user.id)
      .eq("role", "owner")
      .in("group_id", allGroupIds);
    (owned ?? []).forEach((o: any) => manageable.add(o.group_id));

    const manageableIds = Array.from(manageable);
    if (manageableIds.length > 0) {
      const { data: pend } = await supabaseAdmin
        .from("chat_group_join_requests")
        .select("group_id")
        .eq("status", "pending")
        .in("group_id", manageableIds);
      (pend ?? []).forEach((p: any) => {
        const cid = groupToComm.get(p.group_id);
        if (cid) pendingByComm.set(cid, (pendingByComm.get(cid) ?? 0) + 1);
      });
    }
  }

  const communities = rows.map((c: any) => ({
    ...c,
    group_count: counts.get(c.id) ?? 0,
    pending_count: pendingByComm.get(c.id) ?? 0,
  }));
  return NextResponse.json({ success: true, communities });
});

// POST /api/communities — bikin komunitas (siapa aja boleh).
// Auto: pembuat jadi admin + bikin grup Pengumuman.
export const POST = withAuth(async (req, _ctx, user) => {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }
  const name = typeof body?.name === "string" ? body.name.trim() : "";
  const avatar_url = typeof body?.avatar_url === "string" ? body.avatar_url : null;
  if (!name) {
    return NextResponse.json({ success: false, message: "Nama komunitas wajib diisi" }, { status: 400 });
  }
  if (name.length > 60) {
    return NextResponse.json({ success: false, message: "Nama komunitas maks 60 karakter" }, { status: 400 });
  }

  // 1. Komunitas
  const { data: comm, error: cErr } = await supabaseAdmin
    .from("chat_communities")
    .insert({ name, avatar_url, created_by: user.id })
    .select("id,name,avatar_url,created_by,created_at")
    .single();
  if (cErr || !comm) {
    return NextResponse.json({ success: false, message: cErr?.message ?? "Gagal buat komunitas" }, { status: 500 });
  }

  // 2. Pembuat jadi admin komunitas
  const { error: cmErr } = await supabaseAdmin
    .from("chat_community_members")
    .insert({ community_id: comm.id, user_id: user.id, role: "admin" });
  if (cmErr) {
    await supabaseAdmin.from("chat_communities").delete().eq("id", comm.id);
    return NextResponse.json({ success: false, message: cmErr.message }, { status: 500 });
  }

  // 3. Auto-bikin grup Pengumuman (grup biasa + 2 flag)
  const { data: ann, error: aErr } = await supabaseAdmin
    .from("chat_groups")
    .insert({
      name: "Pengumuman",
      description: `Grup pengumuman komunitas ${name}`,
      created_by: user.id,
      community_id: comm.id,
      is_announcement: true,
    })
    .select("id")
    .single();
  if (aErr || !ann) {
    return NextResponse.json({ success: false, message: aErr?.message ?? "Gagal buat grup pengumuman" }, { status: 500 });
  }

  // 4. Pembuat masuk grup Pengumuman
  await supabaseAdmin
    .from("chat_group_members")
    .insert({ group_id: ann.id, user_id: user.id, role: "owner", added_by: user.id });

  return NextResponse.json({ success: true, community: { ...comm, my_role: "admin", group_count: 1 } });
});