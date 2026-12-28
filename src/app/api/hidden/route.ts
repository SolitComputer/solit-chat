import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const MIGRATION_HINT =
  "Fitur ini butuh migrasi DB (migrations/2026-12-28_hidden_messages.sql). Minta admin menjalankannya dulu.";

function isMissingTable(msg: string | undefined): boolean {
  return !!msg && /relation|does not exist|schema cache|chat_hidden_messages/i.test(msg);
}

// POST /api/hidden { message_type: "dm"|"group", message_ids: string[] }
// "Hapus untuk saya": sembunyikan pesan HANYA untuk user ini. Pesan asli tidak diubah,
// jadi tidak perlu broadcast ke lawan bicara. Bisa pesan siapa pun (termasuk "Pesan dihapus").
export const POST = withAuth(async (req, _ctx, user) => {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }
  const type = body?.message_type;
  if (type !== "dm" && type !== "group") {
    return NextResponse.json({ success: false, message: "message_type tidak valid" }, { status: 400 });
  }
  const ids: string[] = Array.isArray(body?.message_ids)
    ? Array.from(new Set((body.message_ids as unknown[]).filter((x): x is string => typeof x === "string" && UUID.test(x)))).slice(0, 100)
    : [];
  if (ids.length === 0) {
    return NextResponse.json({ success: false, message: "message_ids kosong" }, { status: 400 });
  }

  // Pastikan user memang bagian dari percakapan pesan tsb.
  let allowed: string[] = [];
  if (type === "dm") {
    const { data } = await supabaseAdmin.from("messages").select("id, sender_id, receiver_id").in("id", ids);
    allowed = ((data ?? []) as any[])
      .filter((m) => m.sender_id === user.id || m.receiver_id === user.id)
      .map((m) => m.id);
  } else {
    const [{ data: msgs }, { data: mem }] = await Promise.all([
      supabaseAdmin.from("group_messages").select("id, group_id").in("id", ids),
      supabaseAdmin.from("chat_group_members").select("group_id").eq("user_id", user.id),
    ]);
    const mine = new Set(((mem ?? []) as any[]).map((r) => r.group_id));
    allowed = ((msgs ?? []) as any[]).filter((m) => mine.has(m.group_id)).map((m) => m.id);
  }
  if (allowed.length === 0) {
    return NextResponse.json({ success: false, message: "Pesan tidak ditemukan" }, { status: 404 });
  }

  const { error } = await supabaseAdmin
    .from("chat_hidden_messages")
    .upsert(
      allowed.map((id) => ({ user_id: user.id, message_type: type, message_id: id })),
      { onConflict: "user_id,message_type,message_id", ignoreDuplicates: true }
    );
  if (error) {
    return NextResponse.json(
      { success: false, message: isMissingTable(error.message) ? MIGRATION_HINT : error.message },
      { status: 500 }
    );
  }
  // Rapikan: pesan yang disembunyikan ikut keluar dari "Pesan Berbintang" (abaikan error).
  try {
    await supabaseAdmin
      .from("chat_starred_messages")
      .delete()
      .eq("user_id", user.id)
      .eq("message_type", type)
      .in("message_id", allowed);
  } catch {
    /* tabel bintang belum ada → abaikan */
  }
  return NextResponse.json({ success: true, message_ids: allowed });
});
