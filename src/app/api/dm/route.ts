import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { broadcast } from "@/lib/realtime";
import { dmTopic, userTopic } from "@/lib/topics";
import { attachSignedUrls } from "@/lib/storage";

export const runtime = "nodejs";

const SELECT =
  "id, sender_id, receiver_id, content, is_read, is_deleted, edited_at, created_at, attachment_url, attachment_type, attachment_name, attachment_size";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// GET /api/dm?with=<userId> — ambil riwayat DM dengan satu user.
export const GET = withAuth(async (req, _ctx, user) => {
  const { searchParams } = new URL(req.url);
  const withId = searchParams.get("with");
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "100"), 200);
  if (!withId || !UUID.test(withId)) {
    return NextResponse.json({ success: false, message: "Parameter 'with' tidak valid" }, { status: 400 });
  }
  const { data, error } = await supabaseAdmin
    .from("messages")
    .select(SELECT)
    .or(
      `and(sender_id.eq.${user.id},receiver_id.eq.${withId}),` +
        `and(sender_id.eq.${withId},receiver_id.eq.${user.id})`
    )
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }

  // Tandai pesan masuk sebagai dibaca. Hitung dulu apakah ada yang berubah
  // supaya kita cuma broadcast kalau memang ada pembaruan.
  const { data: toRead } = await supabaseAdmin
    .from("messages")
    .select("id")
    .eq("sender_id", withId)
    .eq("receiver_id", user.id)
    .eq("is_read", false);

  if (toRead && toRead.length > 0) {
    await supabaseAdmin
      .from("messages")
      .update({ is_read: true })
      .eq("sender_id", withId)
      .eq("receiver_id", user.id)
      .eq("is_read", false);
    await Promise.all([
      broadcast(dmTopic(user.id, withId), "read", { by: user.id }),
      broadcast(userTopic(withId), "inbox", { by: user.id }),
    ]);
  }

  const withSigned = await attachSignedUrls(data ?? []);
  return NextResponse.json({ success: true, messages: withSigned });
});

// POST /api/dm — kirim DM, lalu broadcast sinyal ke lawan.
export const POST = withAuth(async (req, _ctx, user) => {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }
  const {
    receiver_id,
    content,
    attachment_url,
    attachment_type,
    attachment_name,
    attachment_size,
  } = body;

  if (!receiver_id || !UUID.test(receiver_id)) {
    return NextResponse.json({ success: false, message: "receiver_id tidak valid" }, { status: 400 });
  }
  const text = typeof content === "string" ? content.trim() : "";
  const hasAttach = typeof attachment_url === "string" && attachment_url.length > 0;
  if (!text && !hasAttach) {
    return NextResponse.json({ success: false, message: "Pesan kosong" }, { status: 400 });
  }
  if (text.length > 4000) {
    return NextResponse.json({ success: false, message: "Pesan terlalu panjang" }, { status: 400 });
  }

  const insertBody: Record<string, any> = {
    sender_id: user.id,
    receiver_id,
    content: text,
  };
  if (hasAttach) {
    insertBody.attachment_url = attachment_url;
    insertBody.attachment_type = attachment_type ?? "file";
    insertBody.attachment_name = attachment_name ?? null;
    insertBody.attachment_size = attachment_size ?? null;
  }

  const { data, error } = await supabaseAdmin
    .from("messages")
    .insert(insertBody)
    .select(SELECT)
    .single();
  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }

  await Promise.all([
    broadcast(dmTopic(user.id, receiver_id), "new", { by: user.id }),
    broadcast(userTopic(receiver_id), "inbox", { by: user.id }),
    broadcast(userTopic(user.id), "inbox", { by: user.id }),
  ]);

  const [withSigned] = await attachSignedUrls([data]);
  return NextResponse.json({ success: true, message: withSigned });
});
