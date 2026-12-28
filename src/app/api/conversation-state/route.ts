import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { MUTE_FOREVER } from "@/lib/convState";

export const runtime = "nodejs";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
type Action =
  | "pin"
  | "unpin"
  | "archive"
  | "unarchive"
  | "mark_unread"
  | "mark_read"
  | "mute"
  | "unmute";
const ACTIONS: Action[] = ["pin", "unpin", "archive", "unarchive", "mark_unread", "mark_read", "mute", "unmute"];

// Durasi bisukan: 8 jam / 1 minggu / selalu (ala WhatsApp).
type MuteDuration = "8h" | "1w" | "always";
function muteUntil(d: MuteDuration): string {
  if (d === "always") return MUTE_FOREVER;
  const ms = d === "8h" ? 8 * 60 * 60 * 1000 : 7 * 24 * 60 * 60 * 1000;
  return new Date(Date.now() + ms).toISOString();
}

const MIGRATION_HINT =
  "Fitur ini butuh migrasi DB (migrations/2026-12-28_unread_mute.sql). Minta admin menjalankannya dulu.";

function parsePeer(peer_type: unknown, peer_id: unknown): { ok: true; peer_type: "dm" | "group"; peer_id: string } | { ok: false; res: NextResponse } {
  if (peer_type !== "dm" && peer_type !== "group") {
    return { ok: false, res: NextResponse.json({ success: false, message: "peer_type tidak valid" }, { status: 400 }) };
  }
  if (typeof peer_id !== "string" || !UUID.test(peer_id)) {
    return { ok: false, res: NextResponse.json({ success: false, message: "peer_id tidak valid" }, { status: 400 }) };
  }
  return { ok: true, peer_type, peer_id };
}

// GET /api/conversation-state?peer_type=dm|group&peer_id=<uuid> — state 1 percakapan (dipakai header room).
export const GET = withAuth(async (req, _ctx, user) => {
  const sp = new URL(req.url).searchParams;
  const p = parsePeer(sp.get("peer_type"), sp.get("peer_id"));
  if (!p.ok) return p.res;
  const { data, error } = await supabaseAdmin
    .from("chat_conversation_states")
    .select("*")
    .eq("user_id", user.id)
    .eq("peer_type", p.peer_type)
    .eq("peer_id", p.peer_id)
    .maybeSingle();
  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
  const r: any = data ?? {};
  return NextResponse.json({
    success: true,
    state: {
      pinned_at: r.pinned_at ?? null,
      archived_at: r.archived_at ?? null,
      marked_unread_at: r.marked_unread_at ?? null,
      muted_until: r.muted_until ?? null,
    },
  });
});

// POST /api/conversation-state { peer_type, peer_id, action, duration? }
// Upsert state per-user (pin/arsip/tandai belum dibaca/bisukan) di sidebar. Tidak broadcast ke lawan.
export const POST = withAuth(async (req, _ctx, user) => {
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }
  const p = parsePeer(body?.peer_type, body?.peer_id);
  if (!p.ok) return p.res;
  const { peer_type, peer_id } = p;
  const action = body?.action as Action;
  if (!ACTIONS.includes(action)) {
    return NextResponse.json({ success: false, message: "action tidak dikenal" }, { status: 400 });
  }

  const now = new Date().toISOString();

  // Aksi baru (tandai belum dibaca / bisukan) → cuma kolom itu yang di-upsert.
  // Upsert PostgREST = merge → kolom lain (pin/arsip) nggak ketimpa.
  if (action === "mark_unread" || action === "mark_read" || action === "mute" || action === "unmute") {
    const row: Record<string, any> = { user_id: user.id, peer_type, peer_id };
    if (action === "mark_unread") row.marked_unread_at = now;
    else if (action === "mark_read") row.marked_unread_at = null;
    else if (action === "unmute") row.muted_until = null;
    else {
      const d = body?.duration as MuteDuration;
      if (d !== "8h" && d !== "1w" && d !== "always") {
        return NextResponse.json({ success: false, message: "Durasi bisukan tidak valid" }, { status: 400 });
      }
      row.muted_until = muteUntil(d);
    }
    const { error } = await supabaseAdmin
      .from("chat_conversation_states")
      .upsert(row, { onConflict: "user_id,peer_type,peer_id" });
    if (error) {
      const missingCol = /column|schema cache/i.test(error.message);
      return NextResponse.json(
        { success: false, message: missingCol ? MIGRATION_HINT : error.message },
        { status: 500 }
      );
    }
    return NextResponse.json({ success: true, state: row });
  }

  // Ambil state yang sudah ada (biar field yang nggak disentuh aman).
  const { data: existing } = await supabaseAdmin
    .from("chat_conversation_states")
    .select("pinned_at, archived_at")
    .eq("user_id", user.id)
    .eq("peer_type", peer_type)
    .eq("peer_id", peer_id)
    .maybeSingle();

  const row: Record<string, any> = {
    user_id: user.id,
    peer_type,
    peer_id,
    pinned_at: existing?.pinned_at ?? null,
    archived_at: existing?.archived_at ?? null,
  };

  if (action === "pin") {
    row.pinned_at = now;
    row.archived_at = null; // pin otomatis keluarin dari arsip
  } else if (action === "unpin") {
    row.pinned_at = null;
  } else if (action === "archive") {
    row.archived_at = now;
    row.pinned_at = null; // arsip otomatis lepas pin
  } else if (action === "unarchive") {
    row.archived_at = null;
  }

  const { error } = await supabaseAdmin
    .from("chat_conversation_states")
    .upsert(row, { onConflict: "user_id,peer_type,peer_id" });
  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
  return NextResponse.json({
    success: true,
    state: { pinned_at: row.pinned_at, archived_at: row.archived_at },
  });
});
