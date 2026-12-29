import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { CHAT_BUCKET } from "@/lib/storage";
import { isAdmin } from "@/lib/isAdmin";
import { deleteGroupEvents, recordGroupEvent, recordMemberEvents } from "@/lib/groupEvents";

export const runtime = "nodejs";

const DESC_MAX = 1000;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function getMembership(groupId: string, userId: string) {
  const { data } = await supabaseAdmin
    .from("chat_group_members")
    .select("user_id, role")
    .eq("group_id", groupId)
    .eq("user_id", userId)
    .maybeSingle();
  return data;
}

// Foto grup disimpan sebagai path storage (bucket private). Ubah ke signed URL 1 jam
// biar bisa langsung dipakai di <img>. URL eksternal (http) dilewatkan apa adanya.
async function signAvatar(url: string | null): Promise<string | null> {
  if (!url) return null;
  if (/^https?:\/\//i.test(url)) return url;
  const { data } = await supabaseAdmin.storage
    .from(CHAT_BUCKET)
    .createSignedUrl(url, 3600);
  return data?.signedUrl ?? null;
}

async function fetchDetail(groupId: string) {
  const { data: group, error: gErr } = await supabaseAdmin
    .from("chat_groups")
    .select("id, name, description, avatar_url, created_by, created_at, is_default")
    .eq("id", groupId)
    .maybeSingle();
  if (gErr || !group) return { group: null as any, members: [] as any[] };
  (group as any).avatar_url = await signAvatar((group as any).avatar_url ?? null);

  const { data: rows } = await supabaseAdmin
    .from("chat_group_members")
    .select(
      "user_id, role, joined_at, users!chat_group_members_user_id_fkey(id,name,role,profile_photo_url)"
    )
    .eq("group_id", groupId);

  const members = (rows ?? []).map((r: any) => ({
    user_id: r.user_id,
    role: r.role,
    joined_at: r.joined_at,
    name: r.users?.name ?? "—",
    user_role: r.users?.role ?? "",
    profile_photo_url: r.users?.profile_photo_url ?? null,
  }));
  return { group, members };
}

async function fetchMemberIds(groupId: string): Promise<string[]> {
  const { data } = await supabaseAdmin
    .from("chat_group_members")
    .select("user_id")
    .eq("group_id", groupId);
  return (data ?? []).map((r: any) => r.user_id);
}

// GET /api/groups/[id] — detail + anggota (harus anggota)
export const GET = withAuth(async (_req, ctx, user) => {
  const { id } = (await ctx.params) as { id: string };
  if (!UUID.test(id)) {
    return NextResponse.json({ success: false, message: "ID grup tidak valid" }, { status: 400 });
  }
  const me = await getMembership(id, user.id);
  if (!me) {
    return NextResponse.json({ success: false, message: "Bukan anggota grup" }, { status: 403 });
  }
  const { group, members } = await fetchDetail(id);
  if (!group) {
    return NextResponse.json({ success: false, message: "Grup tidak ditemukan" }, { status: 404 });
  }
  return NextResponse.json({
    success: true,
    group: { ...group, my_role: me.role },
    members,
  });
});

// PATCH /api/groups/[id] — owner-only; action: rename | add_members | remove_member | set_role | set_avatar | set_description
export const PATCH = withAuth(async (req, ctx, user) => {
  const { id } = (await ctx.params) as { id: string };
  if (!UUID.test(id)) {
    return NextResponse.json({ success: false, message: "ID grup tidak valid" }, { status: 400 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }
  const action = body?.action;

  const me = await getMembership(id, user.id);
  const { data: g } = await supabaseAdmin
    .from("chat_groups")
    .select("id, created_by, name, description")
    .eq("id", id)
    .maybeSingle();
  if (!g) {
    return NextResponse.json({ success: false, message: "Grup tidak ditemukan" }, { status: 404 });
  }
  const isOwner = me?.role === "owner" || g.created_by === user.id;
  // Poin 1: admin aplikasi (role ADMIN) boleh kelola grup mana pun, bukan cuma owner.
  const canManage = isOwner || isAdmin(user);
  if (!canManage) {
    return NextResponse.json({ success: false, message: "Hanya owner/admin yang boleh atur grup" }, { status: 403 });
  }

  if (action === "rename") {
    const name = typeof body.name === "string" ? body.name.trim() : "";
    if (!name) return NextResponse.json({ success: false, message: "Nama kosong" }, { status: 400 });
    if (name.length > 60)
      return NextResponse.json({ success: false, message: "Nama maks 60 karakter" }, { status: 400 });
    const { error } = await supabaseAdmin.from("chat_groups").update({ name }).eq("id", id);
    if (error) return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    // Pesan sistem "X mengubah nama grup menjadi ..." — cuma kalau namanya beda.
    if (name !== (g as any).name) await recordGroupEvent(id, user, "name_changed", name);
  } else if (action === "set_description") {
    const desc = typeof body.description === "string" ? body.description.trim() : "";
    if (desc.length > DESC_MAX)
      return NextResponse.json({ success: false, message: `Deskripsi maks ${DESC_MAX} karakter` }, { status: 400 });
    const next = desc || null;
    const { error } = await supabaseAdmin.from("chat_groups").update({ description: next }).eq("id", id);
    if (error) return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    // Pesan sistem — cuma kalau deskripsinya benar-benar berubah.
    if (next !== ((g as any).description ?? null)) {
      await recordGroupEvent(id, user, next ? "description_changed" : "description_removed");
    }
  } else if (action === "add_members") {
    const ids: string[] = Array.isArray(body.member_ids)
      ? body.member_ids.filter((x: any) => typeof x === "string" && UUID.test(x))
      : [];
    if (ids.length === 0)
      return NextResponse.json({ success: false, message: "Pilih minimal 1 anggota" }, { status: 400 });
    const uniqIds = Array.from(new Set(ids));
    // Yang sudah jadi anggota nggak ikut dicatat di pesan sistem.
    const { data: existing } = await supabaseAdmin
      .from("chat_group_members")
      .select("user_id")
      .eq("group_id", id)
      .in("user_id", uniqIds);
    const existingSet = new Set(((existing ?? []) as any[]).map((r) => r.user_id));
    const rows = uniqIds.map((uid) => ({
      group_id: id,
      user_id: uid,
      role: "member",
      added_by: user.id,
    }));
    const { error } = await supabaseAdmin
      .from("chat_group_members")
      .upsert(rows, { onConflict: "group_id,user_id", ignoreDuplicates: true });
    if (error) return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    // Pesan sistem "X menambahkan A, B" (aktor dari JWT, nama target dari tabel users).
    await recordMemberEvents(id, user, "member_added", uniqIds.filter((uid) => !existingSet.has(uid)));
  } else if (action === "remove_member") {
    // STRICT: hanya REAL group owner yang boleh keluarkan anggota.
    // Admin aplikasi (role ADMIN) tidak boleh kick member kalau bukan owner grup,
    // walaupun canManage=true buat action lain (rename, add, dll).
    if (!isOwner) {
      return NextResponse.json(
        { success: false, message: "Hanya owner grup yang boleh keluarkan anggota" },
        { status: 403 }
      );
    }
    const uid = typeof body.user_id === "string" ? body.user_id : "";
    if (!UUID.test(uid))
      return NextResponse.json({ success: false, message: "user_id tidak valid" }, { status: 400 });
    if (uid === g.created_by)
      return NextResponse.json({ success: false, message: "Pembuat grup tidak bisa dikeluarkan" }, { status: 400 });
    const wasMember = await getMembership(id, uid);
    const { error } = await supabaseAdmin
      .from("chat_group_members")
      .delete()
      .eq("group_id", id)
      .eq("user_id", uid);
    if (error) return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    // Pesan sistem "X mengeluarkan Y".
    if (wasMember) await recordMemberEvents(id, user, "member_removed", [uid]);
  } else if (action === "set_role") {
    // STRICT: hanya REAL group owner yang boleh jadiin/lepas owner anggota.
    // Admin aplikasi yang bukan owner grup → ditolak, biar nggak bisa bypass UI
    // lewat Postman/curl (API langsung) walaupun UI sudah di-hidden di frontend.
    if (!isOwner) {
      return NextResponse.json(
        { success: false, message: "Hanya owner grup yang boleh ubah role anggota" },
        { status: 403 }
      );
    }
    const uid = typeof body.user_id === "string" ? body.user_id : "";
    const role = body.role === "owner" ? "owner" : body.role === "member" ? "member" : null;
    if (!UUID.test(uid))
      return NextResponse.json({ success: false, message: "user_id tidak valid" }, { status: 400 });
    if (!role)
      return NextResponse.json({ success: false, message: "role tidak valid" }, { status: 400 });
    // Pembuat grup selalu owner — tidak boleh diturunkan
    if (uid === g.created_by && role === "member")
      return NextResponse.json({ success: false, message: "Pembuat grup tidak bisa diturunkan dari owner" }, { status: 400 });
    const target = await getMembership(id, uid);
    if (!target)
      return NextResponse.json({ success: false, message: "User bukan anggota grup" }, { status: 404 });
    const { error } = await supabaseAdmin
      .from("chat_group_members")
      .update({ role })
      .eq("group_id", id)
      .eq("user_id", uid);
    if (error) return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    // Pesan sistem "X menjadikan Y owner grup" / "X memberhentikan Y sebagai owner"
    // — cuma kalau role-nya benar-benar berubah.
    if ((target as any).role !== role) {
      await recordMemberEvents(id, user, role === "owner" ? "owner_added" : "owner_removed", [uid]);
    }
  } else if (action === "set_avatar") {
    const url =
      typeof body.avatar_url === "string" && body.avatar_url.trim()
        ? body.avatar_url.trim()
        : null;
    const { error } = await supabaseAdmin
      .from("chat_groups")
      .update({ avatar_url: url })
      .eq("id", id);
    if (error) return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    // Pesan sistem "X mengubah/menghapus foto grup ini" (aktor dari JWT, bukan body).
    await recordGroupEvent(id, user, url ? "avatar_changed" : "avatar_removed");
  } else {
    return NextResponse.json({ success: false, message: "Action tidak dikenal" }, { status: 400 });
  }

  const memberIds = await fetchMemberIds(id);
  const { group, members } = await fetchDetail(id);
  return NextResponse.json({
    success: true,
    group: group ? { ...group, my_role: me?.role ?? "owner" } : null,
    members,
    member_ids: memberIds,
  });
});

// DELETE /api/groups/[id] — created_by=me → dissolve; selain itu → keluar grup
export const DELETE = withAuth(async (_req, ctx, user) => {
  const { id } = (await ctx.params) as { id: string };
  if (!UUID.test(id)) {
    return NextResponse.json({ success: false, message: "ID grup tidak valid" }, { status: 400 });
  }
  const me = await getMembership(id, user.id);
  if (!me) {
    return NextResponse.json({ success: false, message: "Bukan anggota grup" }, { status: 403 });
  }
  const { data: g } = await supabaseAdmin
    .from("chat_groups")
    .select("id, created_by")
    .eq("id", id)
    .maybeSingle();
  if (!g) {
    return NextResponse.json({ success: false, message: "Grup tidak ditemukan" }, { status: 404 });
  }

  const memberIdsBefore = await fetchMemberIds(id);

  if (g.created_by === user.id) {
    await supabaseAdmin.from("group_message_reads").delete().eq("group_id", id);
    await supabaseAdmin.from("chat_group_last_read").delete().eq("group_id", id);
    await supabaseAdmin.from("group_messages").delete().eq("group_id", id);
    await supabaseAdmin.from("chat_group_members").delete().eq("group_id", id);
    const { error } = await supabaseAdmin.from("chat_groups").delete().eq("id", id);
    if (error) return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    await deleteGroupEvents(id);
    return NextResponse.json({ success: true, dissolved: true, member_ids: memberIdsBefore });
  }

  const { error } = await supabaseAdmin
    .from("chat_group_members")
    .delete()
    .eq("group_id", id)
    .eq("user_id", user.id);
  if (error) return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  // Pesan sistem "Y keluar".
  await recordGroupEvent(id, user, "member_left");
  return NextResponse.json({ success: true, left: true, member_ids: memberIdsBefore });
});
