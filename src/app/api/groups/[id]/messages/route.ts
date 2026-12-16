import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { attachSignedUrls } from "@/lib/storage";
import { attachPolls } from "@/lib/polls";

export const runtime = "nodejs";

const SELECT =
  "id, group_id, sender_id, sender_name, sender_role, content, reply_to_id, " +
  "is_deleted, edited_at, created_at, pinned_at, poll_id, " +
  "attachment_url, attachment_type, attachment_name, attachment_size";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

async function assertMember(groupId: string, userId: string) {
  const { data } = await supabaseAdmin
    .from("chat_group_members")
    .select("user_id")
    .eq("group_id", groupId)
    .eq("user_id", userId)
    .maybeSingle();
  return !!data;
}

async function memberIds(groupId: string): Promise<string[]> {
  const { data } = await supabaseAdmin
    .from("chat_group_members")
    .select("user_id")
    .eq("group_id", groupId);
  return (data ?? []).map((r: any) => r.user_id);
}

// GET /api/groups/[id]/messages — pesan grup + read_count per pesan + member_count + poll.
export const GET = withAuth(async (req, ctx, user) => {
  const { id } = (await ctx.params) as { id: string };
  if (!UUID.test(id)) {
    return NextResponse.json({ success: false, message: "ID grup tidak valid" }, { status: 400 });
  }
  const isMember = await assertMember(id, user.id);
  if (!isMember) {
    return NextResponse.json({ success: false, message: "Bukan anggota grup" }, { status: 403 });
  }

  const { searchParams } = new URL(req.url);
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "200"), 500);

  const { data: msgs, error } = await supabaseAdmin
    .from("group_messages")
    .select(SELECT)
    .eq("group_id", id)
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }

  const ids = (msgs ?? []).map((m: any) => m.id);
  const readCount = new Map<string, number>();
  if (ids.length > 0) {
    const { data: reads } = await supabaseAdmin
      .from("group_message_reads")
      .select("message_id, user_id")
      .in("message_id", ids);
    (reads ?? []).forEach((r: any) => {
      readCount.set(r.message_id, (readCount.get(r.message_id) ?? 0) + 1);
    });
  }

  const mids = await memberIds(id);
  const member_count = mids.length;

  const withSigned = await attachSignedUrls((msgs ?? []) as any[]);
  const withPolls = await attachPolls(withSigned as any[], user.id);
  const withCounts = withPolls.map((m: any) => ({
    ...m,
    read_count: readCount.get(m.id) ?? 0,
  }));

  return NextResponse.json({
    success: true,
    messages: withCounts,
    member_count,
    member_ids: mids,
  });
});

// POST /api/groups/[id]/messages — kirim pesan grup.
export const POST = withAuth(async (req, ctx, user) => {
  const { id } = (await ctx.params) as { id: string };
  if (!UUID.test(id)) {
    return NextResponse.json({ success: false, message: "ID grup tidak valid" }, { status: 400 });
  }
  const isMember = await assertMember(id, user.id);
  if (!isMember) {
    return NextResponse.json({ success: false, message: "Bukan anggota grup" }, { status: 403 });
  }

  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }
  const text = typeof body?.content === "string" ? body.content.trim() : "";
  const reply_to_id =
    typeof body?.reply_to_id === "string" && UUID.test(body.reply_to_id) ? body.reply_to_id : null;
  const poll_id =
    typeof body?.poll_id === "string" && UUID.test(body.poll_id) ? body.poll_id : null;
  const attachment_url: string | null =
    typeof body?.attachment_url === "string" && body.attachment_url ? body.attachment_url : null;
  const attachment_type: string | null =
    attachment_url && typeof body?.attachment_type === "string" ? body.attachment_type : null;
  const attachment_name: string | null =
    attachment_url && typeof body?.attachment_name === "string" ? body.attachment_name : null;
  const attachment_size: number | null =
    attachment_url && typeof body?.attachment_size === "number" ? body.attachment_size : null;

  if (!text && !attachment_url && !poll_id) {
    return NextResponse.json({ success: false, message: "Pesan kosong" }, { status: 400 });
  }
  if (text.length > 4000) {
    return NextResponse.json({ success: false, message: "Pesan terlalu panjang" }, { status: 400 });
  }

  const { data, error } = await supabaseAdmin
    .from("group_messages")
    .insert({
      group_id: id,
      sender_id: user.id,
      sender_name: user.name,
      sender_role: user.role,
      content: text,
      reply_to_id,
      poll_id,
      attachment_url,
      attachment_type,
      attachment_name,
      attachment_size,
    })
    .select(SELECT)
    .single();
  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }

  const ids = await memberIds(id);
  const [withSigned] = await attachSignedUrls([data as any]);
  const [withPoll] = await attachPolls([withSigned as any], user.id);
  return NextResponse.json({
    success: true,
    message: { ...withPoll, read_count: 0 },
    member_count: ids.length,
    member_ids: ids,
  });
});
