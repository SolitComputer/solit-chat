import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { loadPolls } from "@/lib/polls";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Pastikan user bagian dari percakapan di mana poll_id ini dipakai.
// Boleh vote kalau ada pesan DM (sender/receiver=me) ATAU pesan grup yg
// grup-nya me adalah anggotanya yang mereferensikan poll_id ini.
async function canVote(pollId: string, userId: string): Promise<boolean> {
  const { data: dm } = await supabaseAdmin
    .from("messages")
    .select("id, sender_id, receiver_id")
    .eq("poll_id", pollId)
    .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
    .limit(1);
  if (dm && dm.length > 0) return true;

  const { data: gm } = await supabaseAdmin
    .from("group_messages")
    .select("id, group_id")
    .eq("poll_id", pollId);
  const gids = Array.from(new Set((gm ?? []).map((r: any) => r.group_id)));
  if (gids.length === 0) return false;

  const { data: mem } = await supabaseAdmin
    .from("chat_group_members")
    .select("group_id")
    .eq("user_id", userId)
    .in("group_id", gids)
    .limit(1);
  return !!(mem && mem.length > 0);
}

// POST /api/polls/[id]/vote { option_id?: string, option_ids?: string[] }
export const POST = withAuth(async (req, ctx, user) => {
  const { id } = (await ctx.params) as { id: string };
  if (!UUID.test(id)) {
    return NextResponse.json({ success: false, message: "Poll tidak valid" }, { status: 400 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }

  const rawIds: string[] = Array.isArray(body?.option_ids)
    ? body.option_ids
    : typeof body?.option_id === "string"
    ? [body.option_id]
    : [];
  const optionIds = rawIds.filter((x) => typeof x === "string" && UUID.test(x));
  if (optionIds.length === 0) {
    return NextResponse.json({ success: false, message: "Pilih opsi dulu" }, { status: 400 });
  }

  const { data: poll } = await supabaseAdmin
    .from("chat_polls")
    .select("id, allow_multiple")
    .eq("id", id)
    .maybeSingle();
  if (!poll) {
    return NextResponse.json({ success: false, message: "Poll tidak ditemukan" }, { status: 404 });
  }

  const allowed = await canVote(id, user.id);
  if (!allowed) {
    return NextResponse.json(
      { success: false, message: "Tidak boleh vote di poll ini" },
      { status: 403 }
    );
  }

  // Validasi option_id milik poll ini
  const { data: validOpts } = await supabaseAdmin
    .from("chat_poll_options")
    .select("id")
    .eq("poll_id", id)
    .in("id", optionIds);
  const validSet = new Set((validOpts ?? []).map((o: any) => o.id));
  const picks = optionIds.filter((x) => validSet.has(x));
  if (picks.length === 0) {
    return NextResponse.json({ success: false, message: "Opsi tidak valid" }, { status: 400 });
  }

  if (!poll.allow_multiple) {
    // Hapus suara lama user untuk poll ini, lalu insert satu.
    await supabaseAdmin
      .from("chat_poll_votes")
      .delete()
      .eq("poll_id", id)
      .eq("user_id", user.id);
    const { error } = await supabaseAdmin
      .from("chat_poll_votes")
      .insert({ poll_id: id, option_id: picks[0], user_id: user.id });
    if (error && !/duplicate/i.test(error.message)) {
      return NextResponse.json({ success: false, message: error.message }, { status: 500 });
    }
  } else {
    // Toggle gaya: kalau user sudah vote opsi ini, hapus; kalau belum, insert.
    const { data: existing } = await supabaseAdmin
      .from("chat_poll_votes")
      .select("option_id")
      .eq("poll_id", id)
      .eq("user_id", user.id)
      .in("option_id", picks);
    const have = new Set((existing ?? []).map((x: any) => x.option_id));
    const toAdd = picks.filter((x) => !have.has(x));
    const toRemove = picks.filter((x) => have.has(x));
    if (toAdd.length > 0) {
      await supabaseAdmin.from("chat_poll_votes").insert(
        toAdd.map((oid) => ({ poll_id: id, option_id: oid, user_id: user.id }))
      );
    }
    if (toRemove.length > 0) {
      await supabaseAdmin
        .from("chat_poll_votes")
        .delete()
        .eq("poll_id", id)
        .eq("user_id", user.id)
        .in("option_id", toRemove);
    }
  }

  const map = await loadPolls([id], user.id);
  return NextResponse.json({ success: true, poll: map.get(id) ?? null });
});
