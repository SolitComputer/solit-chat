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

  // Hitung jumlah grup per komunitas (buat subtitle "X grup").
  const ids = rows.map((c: any) => c.id);
  const counts = new Map<string, number>();
  if (ids.length > 0) {
    const { data: grps } = await supabaseAdmin
      .from("chat_groups")
      .select("community_id")
      .in("community_id", ids);
    (grps ?? []).forEach((g: any) => {
      if (g.community_id) counts.set(g.community_id, (counts.get(g.community_id) ?? 0) + 1);
    });
  }
  const communities = rows.map((c: any) => ({ ...c, group_count: counts.get(c.id) ?? 0 }));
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