import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

export const runtime = "nodejs";

// POST /api/polls — create poll + options. Return poll_id.
// Client lalu kirim pesan ke /api/dm atau /api/groups/[id]/messages dengan poll_id.
export const POST = withAuth(async (req, _ctx, user) => {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }

  const question = typeof body?.question === "string" ? body.question.trim() : "";
  const allowMultiple = !!body?.allow_multiple;
  const options: string[] = Array.isArray(body?.options)
    ? body.options
        .map((o: any) => (typeof o === "string" ? o.trim() : ""))
        .filter((s: string) => s.length > 0)
    : [];

  if (!question) {
    return NextResponse.json({ success: false, message: "Pertanyaan wajib diisi" }, { status: 400 });
  }
  if (question.length > 200) {
    return NextResponse.json({ success: false, message: "Pertanyaan maks 200 karakter" }, { status: 400 });
  }
  if (options.length < 2) {
    return NextResponse.json({ success: false, message: "Minimal 2 opsi" }, { status: 400 });
  }
  if (options.length > 12) {
    return NextResponse.json({ success: false, message: "Maks 12 opsi" }, { status: 400 });
  }
  if (options.some((o) => o.length > 100)) {
    return NextResponse.json({ success: false, message: "Opsi maks 100 karakter" }, { status: 400 });
  }

  const { data: poll, error: pErr } = await supabaseAdmin
    .from("chat_polls")
    .insert({
      question,
      allow_multiple: allowMultiple,
      created_by: user.id,
    })
    .select("id, question, allow_multiple, created_by, created_at")
    .single();
  if (pErr || !poll) {
    return NextResponse.json({ success: false, message: pErr?.message ?? "Gagal buat poll" }, { status: 500 });
  }

  const rows = options.map((text, i) => ({ poll_id: poll.id, text, position: i }));
  const { error: oErr } = await supabaseAdmin.from("chat_poll_options").insert(rows);
  if (oErr) {
    await supabaseAdmin.from("chat_polls").delete().eq("id", poll.id);
    return NextResponse.json({ success: false, message: oErr.message }, { status: 500 });
  }

  return NextResponse.json({ success: true, poll_id: poll.id });
});
