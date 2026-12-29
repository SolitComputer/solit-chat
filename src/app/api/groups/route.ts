import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { recordGroupEvent } from "@/lib/groupEvents";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/groups — list grup user (tanpa is_default).
export const GET = withAuth(async (_req, _ctx, user) => {
  const { data, error } = await supabaseAdmin
    .from("chat_group_members")
    .select(
          "group_id, role, chat_groups!inner(id,name,description,avatar_url,created_by,created_at,is_default,is_announcement)"
    )
    .eq("user_id", user.id);
  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
  const groups = (data ?? [])
    .map((r: any) => ({ ...r.chat_groups, my_role: r.role }))
    .filter((g: any) => g && !g.is_default && !g.is_announcement);
  return NextResponse.json({ success: true, groups });
});

// POST /api/groups — bikin grup baru. Response berisi member_ids supaya client
// bisa broadcast inbox ke tiap anggota.
export const POST = withAuth(async (req, _ctx, user) => {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }
  const rawName = typeof body?.name === "string" ? body.name.trim() : "";
  const description = typeof body?.description === "string" ? body.description.trim() : "";
  const memberIds: string[] = Array.isArray(body?.member_ids)
    ? body.member_ids.filter((x: any) => typeof x === "string" && UUID.test(x) && x !== user.id)
    : [];

  if (!rawName) {
    return NextResponse.json({ success: false, message: "Nama grup wajib diisi" }, { status: 400 });
  }
  if (rawName.length > 60) {
    return NextResponse.json({ success: false, message: "Nama grup maks 60 karakter" }, { status: 400 });
  }
  if (memberIds.length < 1) {
    return NextResponse.json({ success: false, message: "Pilih minimal 1 anggota" }, { status: 400 });
  }

  const uniqMembers = Array.from(new Set(memberIds));

  const { data: group, error: gErr } = await supabaseAdmin
    .from("chat_groups")
    .insert({
      name: rawName,
      description: description || null,
      created_by: user.id,
    })
    .select("id,name,description,avatar_url,created_by,created_at,is_default")
    .single();
  if (gErr || !group) {
    return NextResponse.json({ success: false, message: gErr?.message ?? "Gagal buat grup" }, { status: 500 });
  }

  const members = [
    { group_id: group.id, user_id: user.id, role: "owner", added_by: user.id },
    ...uniqMembers.map((id) => ({
      group_id: group.id,
      user_id: id,
      role: "member",
      added_by: user.id,
    })),
  ];

  const { error: mErr } = await supabaseAdmin
    .from("chat_group_members")
    .insert(members);
  if (mErr) {
    await supabaseAdmin.from("chat_groups").delete().eq("id", group.id);
    return NextResponse.json({ success: false, message: mErr.message }, { status: 500 });
  }

  // Pesan sistem pertama: "X membuat grup "Nama"".
  await recordGroupEvent(group.id, user, "group_created", rawName);

  return NextResponse.json({
    success: true,
    group: { ...group, my_role: "owner" },
    member_ids: [user.id, ...uniqMembers],
  });
});
