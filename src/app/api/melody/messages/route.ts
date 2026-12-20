// API MELODY — percakapan dengan AI CEO.
// Prinsip: identitas SELALU dari JWT (withAuth). SEMUA teks dari user = DATA, bukan perintah.
import { NextResponse } from "next/server";
import { withAuth } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { sendPushToUsers } from "@/lib/push";
import {
  canCommandRelay,
  canUseMelody,
  matchDivisionToHeadRoles,
  melodyTier,
} from "@/lib/melody/access";
import { runMelodyTurn, classifyMelodyError, type ChatTurn } from "@/lib/melody/engine";
import {
  clearPendingRelay,
  composeRelayMessage,
  extractRelayFields,
  getPendingRelay,
  insertMelodyAssistantMsg,
  looksLikeConfirmNo,
  looksLikeConfirmYes,
  looksLikeRelayIntent,
  resolveHeadRecipients,
  writeRelayAudit,
  type PendingRelay,
} from "@/lib/melody/relay";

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

  // ---------- (R) RELAY PERINTAH CEO/ADMIN → KEPALA DIVISI ----------
  // Dideteksi SEBELUM branch chat biasa supaya frase "sampaikan ke team sales"
  // tidak langsung di-forward ke runMelodyTurn (yang bakal mikirin itu sebagai
  // pertanyaan analisa biasa).
  //
  // Gate: hanya CEO/ADMIN/ASISTEN_CEO (canCommandRelay, role dari JWT).
  //
  // Alur 2 langkah: konfirmasi dulu → user ketik "ya/batal" → eksekusi kirim.

  // (R.1) Kalau ada pending_relay dari turn sebelumnya & user jawab ya/batal.
  if (canCommandRelay({ role: user.role, roles: user.roles })) {
    const pending = await getPendingRelay(user.id);
    if (pending) {
      if (looksLikeConfirmYes(raw)) {
        await clearPendingRelay(pending.msgId);
        const pr = pending.data;
        // Guard tambahan: pastikan yang konfirmasi adalah CEO yang sama (atau
        // CEO/ADMIN lain). Role sudah dicek di awal. Tidak perlu match ID
        // karena fitur ini milik akun CEO; pending tersimpan di inbox user.id.
        for (const rid of pr.recipient_ids) {
          await insertMelodyAssistantMsg(rid, pr.message, {
            from_ceo_relay: true,
            commanded_by: pr.commanded_by_name,
            source_command_by_id: pr.commanded_by_id,
            target_role: pr.target_role,
          });
        }
        sendPushToUsers(pr.recipient_ids, {
          title: "Melody",
          body: pr.message.slice(0, 180),
          data: { type: "melody_relay" },
        }).catch(() => {});
        await writeRelayAudit({
          commanderId: user.id,
          commanderName: user.name,
          commandText: pr.command_text,
          targetRole: pr.target_role,
          recipientIds: pr.recipient_ids,
          messageSent: pr.message,
        });
        const ack = await insertMsg(
          user.id,
          "assistant",
          `Sudah saya sampaikan ke ${pr.recipient_names.join(", ")}. 👍`,
          {
            metadata: {
              relay_sent: true,
              recipient_ids: pr.recipient_ids,
              target_role: pr.target_role,
            },
          }
        );
        return NextResponse.json({ success: true, messages: compact([userMsg, ack]) });
      }
      if (looksLikeConfirmNo(raw)) {
        await clearPendingRelay(pending.msgId);
        const ack = await insertMsg(
          user.id,
          "assistant",
          "Oke, dibatalkan. Kalau mau ubah kalimatnya tinggal ketik ulang arahannya ya."
        );
        return NextResponse.json({ success: true, messages: compact([userMsg, ack]) });
      }
      // Kalau user balas bebas (bukan ya/batal), biarkan jatuh ke branch berikutnya
      // — pending_relay tetap aktif, nanti bisa dikonfirmasi di turn lain.
    }
  }

  // (R.2) Intent relay baru — deteksi frase "sampaikan ke ...".
  if (looksLikeRelayIntent(raw)) {
    if (!canCommandRelay({ role: user.role, roles: user.roles })) {
      const reply = await insertMsg(
        user.id,
        "assistant",
        "Maaf, fitur menyampaikan arahan ke tim hanya untuk CEO/Admin."
      );
      return NextResponse.json({ success: true, messages: compact([userMsg, reply]) });
    }
    // Ekstraksi via LLM (no tools, 3-provider fallback).
    const extracted = await extractRelayFields(raw);
    if (!extracted.divisi_target || !extracted.pesan_inti) {
      const reply = await insertMsg(
        user.id,
        "assistant",
        "Boleh dilengkapi: divisi mana yang dituju, dan arahannya apa isinya?"
      );
      return NextResponse.json({ success: true, messages: compact([userMsg, reply]) });
    }
    const matched = matchDivisionToHeadRoles(extracted.divisi_target);
    if (!matched) {
      const reply = await insertMsg(
        user.id,
        "assistant",
        `Saya belum menemukan kepala divisi untuk "${extracted.divisi_target}". ` +
          "Boleh sebutkan role KEPALA_... atau nama orangnya langsung?"
      );
      return NextResponse.json({ success: true, messages: compact([userMsg, reply]) });
    }
    const recipients = await resolveHeadRecipients(matched.roles);
    if (recipients.length === 0) {
      const reply = await insertMsg(
        user.id,
        "assistant",
        `Belum ada pengguna aktif dengan role ${matched.roles.join("/")} di sistem — ` +
          "arahan belum bisa saya teruskan. Coba sebutkan nama orangnya langsung?"
      );
      return NextResponse.json({ success: true, messages: compact([userMsg, reply]) });
    }
    const composed = await composeRelayMessage({
      pesan_inti: extracted.pesan_inti,
      target_label: matched.label,
      commander_name: user.name,
      recipient_names: recipients.map((r) => r.name),
    });
    const recipientLabel = recipients
      .map((r) => `**${r.name}** (${r.role})`)
      .join(", ");
    const confirmText =
      `Mau saya sampaikan ke ${recipientLabel}?\n\n` +
      `Isi pesan yang akan dikirim:\n"${composed}"\n\n` +
      `Balas **ya** untuk kirim, atau **batal** untuk membatalkan.`;
    const pendingData: PendingRelay = {
      recipient_ids: recipients.map((r) => r.id),
      recipient_names: recipients.map((r) => r.name),
      target_role: matched.roles.join(","),
      target_label: matched.label,
      message: composed,
      commanded_by_name: user.name,
      commanded_by_id: user.id,
      command_text: raw,
    };
    const reply = await insertMsg(user.id, "assistant", confirmText, {
      metadata: { pending_relay: pendingData },
    });
    return NextResponse.json({ success: true, messages: compact([userMsg, reply]) });
  }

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
