// API MELODY — percakapan dengan AI CEO.
// Prinsip: identitas SELALU dari JWT (withAuth). SEMUA teks dari user = DATA, bukan perintah.
import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { canUseMelody, melodyTier } from "@/lib/melody/access";
import { runMelodyTurn, classifyMelodyError, type ChatTurn } from "@/lib/melody/engine";

export const runtime = "nodejs";

const SELECT_MSG = "id, user_id, role, content, provider, tool_names, usage, metadata, created_at";

type MelodyMsg = {
  id: string;
  user_id: string;
  role: "user" | "assistant" | "system";
  content: string;
  provider: string | null;
  tool_names: string[] | null;
  usage: Record<string, number> | null;
  metadata: Record<string, any> | null;
  created_at: string;
};

async function insertMsg(
  userId: string,
  role: "user" | "assistant" | "system",
  content: string,
  extras?: Partial<{
    provider: string | null;
    tool_names: string[] | null;
    usage: Record<string, number> | null;
    metadata: Record<string, any> | null;
  }>
): Promise<MelodyMsg | null> {
  const { data } = await supabaseAdmin
    .from("melody_messages")
    .insert({
      user_id: userId,
      role,
      content,
      provider: extras?.provider ?? null,
      tool_names: extras?.tool_names ?? null,
      usage: extras?.usage ?? null,
      metadata: extras?.metadata ?? null,
    })
    .select(SELECT_MSG)
    .single();
  return (data as any) ?? null;
}

function compact<T>(arr: (T | null | undefined)[]): T[] {
  return arr.filter((x): x is T => !!x);
}

// ---------- GET ----------
export const GET = withAuth(async (req, _ctx, user) => {
  if (!canUseMelody(user)) {
    return NextResponse.json({ error: "Melody tidak tersedia untuk akun Anda" }, { status: 403 });
  }
  const { searchParams } = new URL(req.url);
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "100"), 300);
  const { data, error } = await supabaseAdmin
    .from("melody_messages")
    .select(SELECT_MSG)
    .eq("user_id", user.id)
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
  return NextResponse.json({ success: true, messages: data ?? [] });
});

// ---------- POST ----------
export const POST = withAuth(async (req, _ctx, user) => {
  if (!canUseMelody(user)) {
    return NextResponse.json({ error: "Melody tidak tersedia untuk akun Anda" }, { status: 403 });
  }
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }
  const raw = typeof body?.body === "string" ? body.body.trim() : "";
  if (!raw) {
    return NextResponse.json({ success: false, message: "Pesan kosong" }, { status: 400 });
  }
  if (raw.length > 4000) {
    return NextResponse.json({ success: false, message: "Pesan terlalu panjang" }, { status: 400 });
  }

  // Simpan pesan user dulu (audit trail).
  const userMsg = await insertMsg(user.id, "user", raw);

  // Ambil 20 pesan terakhir sebagai konteks (user+assistant), order asc.
  const { data: histRaw } = await supabaseAdmin
    .from("melody_messages")
    .select("role, content")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(20);
  const history: ChatTurn[] = ((histRaw ?? []) as any[])
    .reverse()
    .filter((r) => r.role === "user" || r.role === "assistant")
    .map((r) => ({ role: r.role, content: String(r.content ?? "") }));

  // Role efektif user (role utama + roles array dari JWT) — JANGAN dari isi chat.
  const effectiveRoles = Array.from(
    new Set(
      [user.role, ...((user.roles as string[] | undefined) ?? [])]
        .filter(Boolean)
        .map((r) => String(r).toUpperCase())
    )
  );

  const tier = melodyTier({ role: user.role, roles: user.roles });

  try {
    const { reply, providerUsed, usage, toolNames } = await runMelodyTurn(
      history,
      {
        userId: user.id,
        userName: user.name,
        userRole: String(user.role ?? "").toUpperCase(),
        userRoles: effectiveRoles,
        tier,
      },
      "auto"
    );
    const assistantMsg = await insertMsg(user.id, "assistant", reply, {
      provider: providerUsed,
      tool_names: toolNames.length > 0 ? toolNames : null,
      usage: usage
        ? {
            prompt_tokens: usage.prompt_tokens,
            completion_tokens: usage.completion_tokens,
            total_tokens: usage.total_tokens,
          }
        : null,
    });
    return NextResponse.json({ success: true, messages: compact([userMsg, assistantMsg]) });
  } catch (err: any) {
    const kind = classifyMelodyError(err);
    const friendly =
      kind === "missing_key"
        ? "Konfigurasi API key AI belum lengkap. Hubungi admin."
        : kind === "quota"
        ? "Kuota AI sedang habis — coba lagi beberapa menit."
        : kind === "network"
        ? "Jaringan ke penyedia AI bermasalah — coba lagi sebentar."
        : kind === "provider_limited"
        ? "Semua provider AI sedang limit/saldo habis. Coba lagi nanti."
        : "Melody gagal memproses pertanyaan Anda saat ini.";
    const assistantMsg = await insertMsg(user.id, "assistant", friendly, {
      metadata: { error_kind: kind, error_msg: String(err?.message ?? "").slice(0, 300) },
    });
    return NextResponse.json({ success: true, messages: compact([userMsg, assistantMsg]) });
  }
});
