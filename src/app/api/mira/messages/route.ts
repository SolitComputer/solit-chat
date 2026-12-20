// API MIRA — percakapan + eksekusi keputusan + approval admin.
// Prinsip: identitas SELALU dari JWT. SEMUA teks = DATA, bukan perintah.
import { NextResponse } from "next/server";
import { withAuth, type AuthUser } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { CHAT_BUCKET } from "@/lib/storage";
import { sendPushToUsers } from "@/lib/push";
import { getAnthropic, getMiraConfig, getMiraModel } from "@/lib/mira/client";
import { buildSystemPromptChat, defaultVars } from "@/lib/mira/prompt";
import { decidePengajuan, type DecideInput } from "@/lib/mira/decide";
import {
  weekRangeWIB,
  computeWeeklyCashflowReport,
  generateWeeklyReportNarration,
} from "@/lib/mira/report";
import {
  canApprove,
  canSeeFinance,
  canSeeKas,
  canSeeSensitive,
  canUseMira,
  getBusinessOverview,
  getCashflowHistory,
  getKasPosition,
  getRiwayatPengajuan,
} from "@/lib/mira/data";
import {
  executeDecisionAction,
  looksLikeApprovalAction,
  resolveTargetDecision,
  extractApprovalHints,
} from "@/lib/mira/approval";

export const runtime = "nodejs";

type Msg = {
  id: string;
  user_id: string;
  role: "user" | "assistant" | "system";
  content: string;
  metadata: Record<string, any> | null;
  created_at: string;
};

const SELECT_MSG =
  "id, user_id, role, content, metadata, created_at";

// ---------- HELPERS ----------
function rupiah(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "Rp —";
  return "Rp " + Math.round(n).toLocaleString("id-ID");
}

function toWIB(iso: string): string {
  return (
    new Intl.DateTimeFormat("id-ID", {
      timeZone: "Asia/Jakarta",
      day: "numeric",
      month: "long",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso)) + " WIB"
  );
}

function parseNominal(s: string): number | null {
  if (!s) return null;
  const txt = s.toLowerCase().replace(/\s+/g, " ");
  // "rp 2.500.000" / "rp2500000" / "2jt" / "500rb" / "2,5 juta"
  const m1 = txt.match(/rp\.?\s*([0-9][0-9.,]*)/i);
  if (m1) {
    const raw = m1[1].replace(/\./g, "").replace(/,/g, "");
    const n = parseInt(raw, 10);
    if (Number.isFinite(n) && n > 0) return n;
  }
  const m2 = txt.match(/([0-9]+(?:[.,][0-9]+)?)\s*(jt|juta)/i);
  if (m2) {
    const n = parseFloat(m2[1].replace(",", "."));
    if (Number.isFinite(n) && n > 0) return Math.round(n * 1_000_000);
  }
  const m3 = txt.match(/([0-9]+(?:[.,][0-9]+)?)\s*(rb|rbu|ribu|k)/i);
  if (m3) {
    const n = parseFloat(m3[1].replace(",", "."));
    if (Number.isFinite(n) && n > 0) return Math.round(n * 1_000);
  }
  // angka polos setelah kata konteks: "sebesar 1.000", "nominal 50.000",
  // "sebesar rp 2.500.000" (prefix rp opsional)
  const m0 = txt.match(/(?:nominal|sebesar|senilai|sejumlah|total)\s+(?:rp\.?\s*)?([0-9][0-9.,]*)/i);
  if (m0) {
    const raw = m0[1].replace(/\./g, "").replace(/,/g, "");
    const n = parseInt(raw, 10);
    if (Number.isFinite(n) && n > 0) return n;
  }
  return null;
}

function looksLikePengajuan(text: string): boolean {
  const t = text.toLowerCase();
  return (
    /(ajukan|mengajukan|ajuin|ngajuin|ngajukan|pengajuan|mohon|minta|butuh|request|perlu)/i.test(t) &&
    (/\b(dana|uang|biaya|duit|anggaran|budget)\b/.test(t) || parseNominal(t) !== null)
  );
}

// Deteksi PERTANYAAN tentang pengajuan (siapa/berapa/status/riwayat/dll),
// BUKAN niat mengajukan dana. Kalau true → jangan masuk alur "pengajuan baru",
// biar dijawab di chat biasa pakai konteks histori_pengajuan. Fix bug: pesan
// "siapa yang terakhir mengajukan dana?" dulu salah dikira mau ajukan.
function looksLikePengajuanQuery(text: string): boolean {
  const t = text.toLowerCase();
  return (
    /\b(siapa|apa|apakah|kapan|mana|kenapa|mengapa|bagaimana|gimana|berapakah|berapa banyak)\b/.test(t) ||
    /\b(cek|lihat|tampilkan|tunjukkan|daftar|list|riwayat|history|status|rekap|sebutkan|sebutin|nanya|tanya)\b/.test(t) ||
    /\byang\s+(terakhir|barusan|baru\s*saja|pertama|tadi)\b/.test(t)
  );
}

function looksLikeConfirmYes(text: string): boolean {
  const t = text.trim().toLowerCase();
  if (t.length === 0 || t.length > 40) return false;
  return /^(ya|iya|benar|betul|betu|yoi|ok(e|ey|elah)?|yup|yes|lanjut|setuju|siap|yoih|y|sip)\b(,?\s+ajukan)?[\s.!,]*$/.test(t);
}

// Detect permintaan Laporan Keuangan Mingguan — frase longgar di Bahasa Indonesia.
// Return objek { requested: boolean, label: "ini" | "lalu" } biar pemanggil
// tahu apakah user minta minggu berjalan atau minggu sebelumnya.
function looksLikeLaporanRequest(text: string): { requested: boolean; label: "ini" | "lalu" } {
  const t = text.toLowerCase();
  const matchesFrase =
    /\blaporan\s+keuangan\b/.test(t) ||
    /\brekap\s+keuangan\b/.test(t) ||
    /\breport\s+keuangan\b/.test(t) ||
    /\blaporan\s+(?:cashflow|minggu|mingguan)\b/.test(t) ||
    /\brekap\s+(?:cashflow|minggu|mingguan)\b/.test(t) ||
    /\bcashflow\s+(?:minggu|mingguan)\b/.test(t);
  if (!matchesFrase) return { requested: false, label: "ini" };
  const label: "ini" | "lalu" =
    /\bminggu\s+(?:lalu|kemarin|kemaren|sebelumnya)\b/.test(t) ? "lalu" : "ini";
  return { requested: true, label };
}

function looksLikeConfirmNo(text: string): boolean {
  const t = text.trim().toLowerCase();
  if (t.length === 0 || t.length > 40) return false;
  return /^(batal|cancel|ga|gak|engga|enggak|tidak|nggak|jangan|skip|no|nope|n|cancel)\b[\s.!,]*$/.test(t);
}

// Niat MEMBATALKAN pengajuan — lebih longgar dari looksLikeConfirmNo (boleh
// kalimat panjang: "saya ngga jadi ngajuin yang 30jt itu", "batalin dong").
function looksLikeCancel(text: string): boolean {
  const t = text.trim().toLowerCase();
  if (/\bbatal(in|kan|ken)?\b|\bcancel\b|\burung(kan)?\b|\b(di|mem)batalkan\b/.test(t)) return true;
  // "<negasi> jadi" → ga jadi, ngga jadi, nga jadi, enggak jadi, tidak jadi, dst.
  if (/\b(ga|gak|gk|ngga|nggak|nga|ngak|enggak|engga|tidak|tdk|ndak|kaga|kagak)\s*jadi\b/.test(t)) return true;
  return false;
}

// ADMIN approval regex (deterministik, BUKAN AI)
const RE_SETUJU = /^SETUJU\s+([A-Za-z0-9-]{6,})\s*$/i;
const RE_TOLAK = /^TOLAK\s+([A-Za-z0-9-]{6,})(?:\s+(.+))?\s*$/i;

async function insertMsg(
  userId: string,
  role: "user" | "assistant" | "system",
  content: string,
  metadata?: Record<string, any> | null
): Promise<Msg | null> {
  const { data } = await supabaseAdmin
    .from("ai_cfo_messages")
    .insert({ user_id: userId, role, content, metadata: metadata ?? null })
    .select(SELECT_MSG)
    .single();
  return (data as any) ?? null;
}

async function getPendingPengajuan(
  userId: string
): Promise<{ msgId: string; data: DecideInput } | null> {
  // Cari pesan ASSISTANT terakhir milik user yang punya metadata.pending_pengajuan
  const { data } = await supabaseAdmin
    .from("ai_cfo_messages")
    .select(SELECT_MSG)
    .eq("user_id", userId)
    .eq("role", "assistant")
    .order("created_at", { ascending: false })
    .limit(5);
  if (!Array.isArray(data)) return null;
  for (const r of data as any[]) {
    const p = r?.metadata?.pending_pengajuan;
    if (p && typeof p === "object" && typeof p.nominal === "number") {
      return { msgId: String(r.id), data: p as DecideInput };
    }
  }
  return null;
}

async function clearPendingPengajuan(msgId: string): Promise<void> {
  await supabaseAdmin
    .from("ai_cfo_messages")
    .update({ metadata: { cleared: true } })
    .eq("id", msgId);
}

async function getPendingApproval(
  userId: string
): Promise<{ msgId: string; data: { decisionId: string; action: "approve" | "reject"; requesterName: string; nominal: number; kategori: string; reason: string } } | null> {
  const { data } = await supabaseAdmin
    .from("ai_cfo_messages")
    .select(SELECT_MSG)
    .eq("user_id", userId)
    .eq("role", "assistant")
    .order("created_at", { ascending: false })
    .limit(5);
  if (!Array.isArray(data)) return null;
  for (const r of data as any[]) {
    const p = r?.metadata?.pending_approval;
    if (p && typeof p === "object" && typeof p.decisionId === "string") {
      return { msgId: String(r.id), data: p };
    }
  }
  return null;
}

async function clearPendingApproval(msgId: string): Promise<void> {
  await supabaseAdmin
    .from("ai_cfo_messages")
    .update({ metadata: { cleared: true } })
    .eq("id", msgId);
}

async function getUserIdsByRole(role: string): Promise<string[]> {
  const needle = role.toUpperCase();
  const { data } = await supabaseAdmin
    .from("users")
    .select("id,role,roles,is_active")
    .or(`role.ilike.${needle},roles.cs.{${needle}}`);
  const ids: string[] = [];
  for (const u of (data ?? []) as any[]) {
    if (u.is_active === false) continue;
    ids.push(String(u.id));
  }
  return ids;
}

async function sendMiraMessageTo(
  recipientUserId: string,
  content: string,
  metadata?: Record<string, any>
): Promise<void> {
  await supabaseAdmin
    .from("ai_cfo_messages")
    .insert({
      user_id: recipientUserId,
      role: "assistant",
      content,
      metadata: metadata ?? null,
    });
}

// ---------- GET ----------
export const GET = withAuth(async (req, _ctx, user) => {
  if (!canUseMira(user)) {
    return NextResponse.json({ error: "Mira tidak tersedia untuk role Anda" }, { status: 403 });
  }
  const { searchParams } = new URL(req.url);
  const limit = Math.min(parseInt(searchParams.get("limit") ?? "100"), 300);
  const { data, error } = await supabaseAdmin
    .from("ai_cfo_messages")
    .select(SELECT_MSG)
    .eq("user_id", user.id)
    .order("created_at", { ascending: false }) // ambil yang TERBARU dulu
    .limit(limit);
  if (error) {
    return NextResponse.json({ success: false, message: error.message }, { status: 500 });
  }
  // Balik ke urutan kronologis (lama → baru) buat ditampilkan. Sebelumnya
  // ascending+limit malah ngambil 100 pesan TERLAMA, jadi pesan baru (ke-101+)
  // kepotong & "hilang" dari chat.
  const msgs = ((data ?? []) as any[]).reverse();
  const imgPaths = Array.from(
    new Set(
      msgs
        .map((m) => m?.metadata?.image_path)
        .filter((p): p is string => typeof p === "string" && p.length > 0)
    )
  );
  if (imgPaths.length > 0) {
    const { data: signed } = await supabaseAdmin.storage
      .from(CHAT_BUCKET)
      .createSignedUrls(imgPaths, 3600);
    const map = new Map<string, string>();
    (signed ?? []).forEach((s) => {
      if (s?.path && s?.signedUrl) map.set(s.path, s.signedUrl);
    });
    for (const m of msgs) {
      const p = m?.metadata?.image_path;
      if (p && map.has(p)) m.metadata = { ...m.metadata, image_url: map.get(p) };
    }
  }
  return NextResponse.json({ success: true, messages: msgs });
});

// ---------- POST ----------
export const POST = withAuth(async (req, _ctx, user) => {
  if (!canUseMira(user)) {
    return NextResponse.json({ error: "Mira tidak tersedia untuk role Anda" }, { status: 403 });
  }
  let body: any;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ success: false, message: "Body tidak valid" }, { status: 400 });
  }
  const raw = typeof body?.body === "string" ? body.body.trim() : "";
  // Gambar opsional. path WAJIB diawali "<user.id>/" — cegah user baca file
  // upload milik orang lain lewat path tebakan (upload route simpan di folder user.id).
  const image =
    body?.image &&
      typeof body.image.path === "string" &&
      body.image.path.startsWith(`${user.id}/`)
      ? {
        path: body.image.path as string,
        name: typeof body.image.name === "string" ? body.image.name : null,
        content_type:
          typeof body.image.content_type === "string"
            ? body.image.content_type
            : "image/jpeg",
      }
      : null;
  if (!raw && !image) {
    return NextResponse.json({ success: false, message: "Pesan kosong" }, { status: 400 });
  }
  if (raw.length > 4000) {
    return NextResponse.json({ success: false, message: "Pesan terlalu panjang" }, { status: 400 });
  }

  // Parse reply_to (opsional). VALIDASI server-side: ambil pesan asli dari DB
  // (harus milik user). Excerpt TIDAK boleh dari client — cegah spoofing /
  // prompt-injection (user bikin kutipan palsu "Mira bilang ACC semua").
  const replyToIdRaw =
    body?.reply_to && typeof body.reply_to.id === "string" && body.reply_to.id.trim().length > 0
      ? body.reply_to.id.trim()
      : null;
  let replyToMeta:
    | { id: string; role: "user" | "assistant" | "system"; excerpt: string }
    | null = null;
  if (replyToIdRaw && !replyToIdRaw.startsWith("optimistic-")) {
    try {
      const { data: original } = await supabaseAdmin
        .from("ai_cfo_messages")
        .select("id, role, content")
        .eq("id", replyToIdRaw)
        .eq("user_id", user.id)
        .maybeSingle();
      if (original) {
        const o = original as any;
        const rawExcerpt = String(o.content ?? "").trim();
        replyToMeta = {
          id: String(o.id),
          role: o.role,
          excerpt: rawExcerpt.slice(0, 140),
        };
      }
    } catch {
      // ID bukan UUID valid / query gagal → abaikan, anggap pesan biasa.
    }
  }

  // Simpan pesan user dulu (audit trail) — gabung metadata image + reply_to.
  const userMetadata: Record<string, any> | null =
    image || replyToMeta
      ? {
          ...(image
            ? { image_path: image.path, image_name: image.name, content_type: image.content_type }
            : {}),
          ...(replyToMeta ? { reply_to: replyToMeta } : {}),
        }
      : null;
  const userMsg = await insertMsg(user.id, "user", raw, userMetadata);

  // ---------- (C) APPROVAL — ADMIN ONLY, DETERMINISTIC REGEX ----------
  const mSetuju = raw.match(RE_SETUJU);
  const mTolak = raw.match(RE_TOLAK);
  if (!image && (mSetuju || mTolak) && canApprove([user.role, ...(user.roles ?? [])])) {
    const decId = (mSetuju ? mSetuju[1] : mTolak![1]).trim();
    const alasanManual = mTolak ? (mTolak[2] ?? "").trim() : "";
    const action: "approve" | "reject" = mSetuju ? "approve" : "reject";

    const result = await executeDecisionAction({
      decisionId: decId,
      action,
      reason: alasanManual,
      actor: user,
    });

    const adminReply = await insertMsg(user.id, "assistant", result.message);
    return NextResponse.json({ success: true, messages: compact([userMsg, adminReply]) });
  }

  // ---------- (D) LAPORAN KEUANGAN MINGGUAN (on-demand) ----------
  // Dideteksi SEBELUM alur pengajuan/confirm supaya frase "laporan keuangan"
  // tidak ketangkep sebagai "pengajuan dana". Gate: hanya role yang lolos
  // canSeeKas (ADMIN) — role lain ditolak sopan.
  const laporanReq = looksLikeLaporanRequest(raw);
  if (laporanReq.requested) {
    if (!canSeeKas({ role: user.role, roles: user.roles })) {
      const reply = await insertMsg(
        user.id,
        "assistant",
        "Mohon maaf, Laporan Keuangan Mingguan khusus untuk Admin. Saya belum bisa berbagi angka cashflow mingguan ke role lain."
      );
      return NextResponse.json({ success: true, messages: compact([userMsg, reply]) });
    }
    try {
      const range = weekRangeWIB(laporanReq.label);
      const agg = await computeWeeklyCashflowReport(range);
      const { text, usedFallback } = await generateWeeklyReportNarration(agg);
      const header = `📊 **Laporan Keuangan Mingguan Mira** — ${range.startWIB} s/d ${range.endWIB} (WIB)\n\n`;
      const reply = await insertMsg(user.id, "assistant", header + text, {
        source: "weekly_report",
        range_start: range.startWIB,
        range_end: range.endWIB,
        label: laporanReq.label,
        used_fallback: usedFallback,
        totals: {
          masuk: agg.current.totalMasuk,
          keluar: agg.current.totalKeluar,
          net: agg.current.net,
        },
      });
      return NextResponse.json({ success: true, messages: compact([userMsg, reply]) });
    } catch (err: any) {
      console.error("[mira weekly-report on-demand] gagal:", err?.message ?? err);
      const reply = await insertMsg(
        user.id,
        "assistant",
        "Mira gagal menghitung laporan keuangan saat ini. Coba beberapa saat lagi."
      );
      return NextResponse.json({ success: true, messages: compact([userMsg, reply]) });
    }
  }

  // ---------- (C.2) PENDING APPROVAL CONFIRMATION (natural) ----------
  // Admin sudah lihat konfirmasi Mira dan sekarang menjawab.
  const pendingApproval = await getPendingApproval(user.id);
  if (!image && pendingApproval && canApprove([user.role, ...(user.roles ?? [])])) {
    const pa = pendingApproval.data;
    if (looksLikeConfirmNo(raw) || looksLikeCancel(raw)) {
      await clearPendingApproval(pendingApproval.msgId);
      const reply = await insertMsg(user.id, "assistant", "Oke, dibatalkan. Pengajuan tidak diubah.");
      return NextResponse.json({ success: true, messages: compact([userMsg, reply]) });
    }
    // Untuk approve: "ya" → eksekusi. Untuk reject: "ya" → tanpa alasan, teks lain → alasan.
    let shouldExecute = false;
    let reason = "";
    if (pa.action === "approve") {
      if (looksLikeConfirmYes(raw)) {
        shouldExecute = true;
      }
      // Teks lain selain batal → anggap juga konfirmasi (admin mungkin bilang "oke setuju")
      if (!shouldExecute && !looksLikeConfirmNo(raw) && !looksLikeCancel(raw)) {
        shouldExecute = true;
      }
    } else {
      // reject: "ya" → tanpa alasan, teks bebas non-batal → alasan
      if (looksLikeConfirmYes(raw)) {
        shouldExecute = true;
        reason = "";
      } else {
        shouldExecute = true;
        reason = raw.trim();
      }
    }
    if (shouldExecute) {
      await clearPendingApproval(pendingApproval.msgId);
      const result = await executeDecisionAction({
        decisionId: pa.decisionId,
        action: pa.action,
        reason: reason || pa.reason || "",
        actor: user,
      });
      const reply = await insertMsg(user.id, "assistant", result.message);
      return NextResponse.json({ success: true, messages: compact([userMsg, reply]) });
    }
  }

  // ---------- (C.3) NATURAL APPROVAL DETECTION (approver only) ----------
  const isApprover = canApprove([user.role, ...(user.roles ?? [])]);
  if (!image && isApprover) {
    const approvalIntent = looksLikeApprovalAction(raw);
    if (approvalIntent) {
      const hints = await extractApprovalHints(raw);
      const resolved = await resolveTargetDecision(raw, hints);

      if (resolved.found === "none") {
        const reply = await insertMsg(
          user.id,
          "assistant",
          resolved.message + "\n<pilihan>\nPengajuan yang perlu disetujui\n</pilihan>"
        );
        return NextResponse.json({ success: true, messages: compact([userMsg, reply]) });
      }

      if (resolved.found === "many") {
        let listText = "Ada beberapa pengajuan yang cocok. Mau yang mana?\n\n";
        for (const c of resolved.candidates) {
          listText += `• **${c.requesterName}** — ${rupiah(c.nominal)} (${c.kategori})\n  ID: \`${c.id}\`\n`;
        }
        listText += "\nSebutkan ID-nya atau ketik lebih spesifik.";
        const reply = await insertMsg(user.id, "assistant", listText);
        return NextResponse.json({ success: true, messages: compact([userMsg, reply]) });
      }

      // found === "one" → konfirmasi dulu
      const d = resolved.row as any;
      const actionLabel = approvalIntent.action === "approve" ? "SETUJUI" : "TOLAK";
      const requesterName = d.requester_name ?? "-";
      const nominal = d.nominal ?? 0;
      const kategori = d.kategori ?? "-";
      const keperluan = d.keperluan ?? "-";

      let confirmText: string;
      if (approvalIntent.action === "reject") {
        confirmText =
          `Mau saya **${actionLabel}** pengajuan **${requesterName}** — ${rupiah(nominal)} (${kategori}: ${keperluan})?\n\n` +
          `Balas alasan penolakannya, atau ketik **ya** untuk tolak tanpa alasan. Ketik **batal** untuk urung.`;
      } else {
        confirmText =
          `Mau saya **${actionLabel}** pengajuan **${requesterName}** — ${rupiah(nominal)} (${kategori}: ${keperluan})?\n\n` +
          `Ketik **ya** untuk setujui, atau **batal** untuk urung.`;
      }

      const reply = await insertMsg(user.id, "assistant", confirmText, {
        pending_approval: {
          decisionId: resolved.decisionId,
          action: approvalIntent.action,
          requesterName,
          nominal,
          kategori,
          reason: hints?.alasan ?? "",
        },
      });
      return NextResponse.json({ success: true, messages: compact([userMsg, reply]) });
    }
  }

  // ---------- (B.2) Konfirmasi "ya" untuk pending pengajuan ----------
  const pending = await getPendingPengajuan(user.id);
  if (!image && pending && looksLikeConfirmYes(raw)) {
    await clearPendingPengajuan(pending.msgId);

    // Tahap 1: INSERT baris fund_requests di POS (status default "Menunggu").
    // HANYA kolom submission yang di-set — approval/eksekusi/realisasi/
    // cancellation DILARANG disentuh di tahap ini.
    const { data: fr, error: frErr } = await supabaseAdmin
      .from("fund_requests")
      .insert({
        requester_id: user.id,
        requester_name: user.name,
        purpose: pending.data.keperluan || pending.data.kategori,
        amount: pending.data.nominal,
        payment_method: "CASH",
        branch: "UTAMA",
      })
      .select("id")
      .single();
    if (frErr) {
      console.error("[mira] gagal insert fund_requests:", frErr);
    }

    const res = await decidePengajuan(user, pending.data);

    // Simpan fund_request_id ke baris ai_cfo_decisions (kolom uuid baru).
    // UPDATE dari sini supaya decide.ts tetap bersih (spec: jangan diubah).
    if (res.decisionId) {
      await supabaseAdmin
        .from("ai_cfo_decisions")
        .update({ fund_request_id: fr?.id ?? null })
        .eq("id", res.decisionId);
    }

    // Tahap 2a: tulis keputusan Mira ke kolom approval fund_requests.
    // Zona kuning (eskalasi) → JANGAN disentuh, biarkan status "Menunggu"
    // sampai admin manusia memutuskan (handler SETUJU/TOLAK).
    // DILARANG sentuh is_executed/executed_*/realisasi_*/is_cancelled/cancelled_*.
    if (fr?.id && res.zona === "hijau") {
      await supabaseAdmin
        .from("fund_requests")
        .update({
          is_approved: true,
          approved_by_id: null,
          approved_by_name: "Mira (AI CFO)",
          approved_at: new Date().toISOString(),
        })
        .eq("id", fr.id)
        .eq("is_executed", false)
        .eq("is_cancelled", false)
        .eq("is_rejected", false);
    } else if (fr?.id && res.zona === "merah") {
      await supabaseAdmin
        .from("fund_requests")
        .update({
          is_rejected: true,
          rejected_by_id: "MIRA_AI",
          rejected_by_name: "Mira (AI CFO)",
          rejected_at: new Date().toISOString(),
          rejection_reason: res.pesanPemohon.slice(0, 500),
        })
        .eq("id", fr.id)
        .eq("is_executed", false)
        .eq("is_cancelled", false)
        .eq("is_approved", false);
    }

    const frFailedNote = frErr
      ? "\n\n⚠️ Catatan: baris pengajuan belum tercatat di tabel POS (fund_requests). Hubungi admin."
      : "";

    // Pemohon hanya melihat pesan natural (pesanPemohon), yang sudah difilter
    // dari aturan internal & angka kas di decide.ts. Alasan detail berisi angka
    // batas tetap tersimpan di ai_cfo_decisions + audit log, dan dikirim ke Admin.
    const replyText =
      res.pesanPemohon +
      frFailedNote +
      "\n<pilihan>\nCek status pengajuan saya\nAjukan dana lagi\n</pilihan>";
    const reply = await insertMsg(user.id, "assistant", replyText, {
      decision_id: res.decisionId,
      fund_request_id: fr?.id ?? null,
    });

    // Notifikasi lanjutan
    if (res.status === "acc_by_ai") {
      const purchIds = await getUserIdsByRole("PURCHASING");
      const purchMsg = `Pengajuan ${rupiah(pending.data.nominal)} (${pending.data.kategori}) dari ${user.name} untuk "${pending.data.keperluan}" sudah disetujui Mira dan siap dicairkan.`;
      for (const uid of purchIds) {
        if (uid === user.id) continue;
        await sendMiraMessageTo(uid, purchMsg, { decision_id: res.decisionId });
      }
      if (purchIds.length > 0) {
        sendPushToUsers(purchIds, {
          title: "Mira",
          body: purchMsg.slice(0, 180),
          data: { type: "mira_ready_disburse", decision_id: res.decisionId },
        }).catch(() => { });
      }
    } else if (res.status === "pending_human") {
      const adminIds = await getUserIdsByRole("ADMIN");
      const adminMsg =
        `🟡 ESKALASI dari Mira\n` +
        `Pemohon: ${user.name} (${user.role})\n` +
        `Pengajuan: ${rupiah(pending.data.nominal)} — ${pending.data.kategori}\n` +
        `Keperluan: ${pending.data.keperluan}\n\n` +
        `Analisa Mira:\n- ${res.alasan.join("\n- ")}\n\n` +
        `Tekan tombol di bawah, atau ketik \`TOLAK ${res.decisionId} <alasan>\` kalau mau menolak dengan alasan.\n` +
        `<pilihan>\nSetujui | SETUJU ${res.decisionId}\nTolak | TOLAK ${res.decisionId}\n</pilihan>`;
      for (const uid of adminIds) {
        if (uid === user.id) continue;
        await sendMiraMessageTo(uid, adminMsg, { decision_id: res.decisionId });
      }
      if (adminIds.length > 0) {
        sendPushToUsers(adminIds, {
          title: "Mira",
          body: `Pengajuan ${rupiah(pending.data.nominal)} dari ${user.name} butuh review.`,
          data: { type: "mira_escalate", decision_id: res.decisionId },
        }).catch(() => { });
      }
    }

    // Transparansi (opsi B): pemohon yang punya wewenang approve + keputusan
    // OTOMATIS Mira (ACC/tolak) → kabari admin LAIN sebagai "FYI". Bukan minta
    // approval; cuma jejak pemisahan wewenang.
    if (res.requesterIsApprover && (res.status === "acc_by_ai" || res.status === "rejected_by_ai")) {
      const otherAdmins = (await getUserIdsByRole("ADMIN")).filter((uid) => uid !== user.id);
      if (otherAdmins.length > 0) {
        const hasil = res.status === "acc_by_ai" ? "DISETUJUI" : "DITOLAK";
        const fyiMsg =
          `ℹ️ FYI — pengajuan dari sesama pemegang wewenang\n` +
          `${user.name} (${user.role}) mengajukan ${rupiah(pending.data.nominal)} (${pending.data.kategori}) untuk "${pending.data.keperluan}".\n` +
          `Keputusan Mira: ${hasil} otomatis. Ini pemberitahuan, bukan permintaan persetujuan.`;
        for (const uid of otherAdmins) {
          await sendMiraMessageTo(uid, fyiMsg, { decision_id: res.decisionId, fyi: true });
        }
        sendPushToUsers(otherAdmins, {
          title: "Mira",
          body: `FYI: ${user.name} (${user.role}) — pengajuan ${rupiah(pending.data.nominal)} ${hasil.toLowerCase()} otomatis.`,
          data: { type: "mira_fyi", decision_id: res.decisionId },
        }).catch(() => { });
      }
    }

    return NextResponse.json({ success: true, messages: compact([userMsg, reply]) });
  }

  // Batal saat masih TAHAP KONFIRMASI (belum tersubmit) → batalkan draft-nya.
  if (!image && pending && (looksLikeConfirmNo(raw) || looksLikeCancel(raw))) {
    await clearPendingPengajuan(pending.msgId);
    const reply = await insertMsg(
      user.id,
      "assistant",
      "Oke, pengajuan dibatalkan. Kalau mau ajukan ulang tinggal ketik lagi ya."
    );
    return NextResponse.json({ success: true, messages: compact([userMsg, reply]) });
  }

  // Niat membatalkan TAPI tidak ada draft pending → pengajuan sudah tersubmit.
  // Mira tidak bisa membatalkan yang sudah masuk → arahkan ke Purchasing.
  if (!image && !pending && looksLikeCancel(raw) && !looksLikePengajuanQuery(raw)) {
    const reply = await insertMsg(
      user.id,
      "assistant",
      "Mohon maaf, pengajuan yang sudah diajukan tidak bisa saya batalkan dari sini ya. " +
        "Pengajuan yang sudah masuk hanya bisa dibatalkan lewat tim Purchasing. " +
        "Kalau memang perlu dibatalkan, silakan hubungi Purchasing untuk diproses langsung.\n" +
        "<pilihan>\nCek status pengajuan saya\nAjukan dana\n</pilihan>"
    );
    return NextResponse.json({ success: true, messages: compact([userMsg, reply]) });
  }

  // ---------- (B.1) PENGAJUAN BARU ----------
  const nominalGuess = parseNominal(raw);
  if (!image && !looksLikePengajuanQuery(raw) && (looksLikePengajuan(raw) || nominalGuess !== null)) {
    // Ekstrak {nominal, kategori, keperluan} via Claude (JSON)
    const extracted = await extractPengajuanFields(raw, user);
    if (!extracted.nominal || !extracted.kategori || !extracted.keperluan) {
      // Kurang info → tanya
      const missing: string[] = [];
      if (!extracted.nominal) missing.push("nominal (contoh: Rp 300.000)");
      if (!extracted.kategori) missing.push("kategori (contoh: ATK / Bensin / Service)");
      if (!extracted.keperluan) missing.push("keperluan (dipakai buat apa)");
      const askText =
        missing.length === 3
          ? `Boleh. Mau ajukan berapa, dan dananya untuk keperluan apa?`
          : `Siap, tinggal dilengkapi ${missing.join(" dan ")} ya.`;
      const reply = await insertMsg(user.id, "assistant", askText);
      return NextResponse.json({ success: true, messages: compact([userMsg, reply]) });
    }
    const pengajuan: DecideInput = {
      nominal: extracted.nominal,
      kategori: extracted.kategori,
      keperluan: extracted.keperluan,
    };
    const confirmText = `Saya catat ya: **${rupiah(pengajuan.nominal)}** untuk ${pengajuan.keperluan} (${pengajuan.kategori}). Sudah benar?\n<pilihan>\nYa, ajukan\nBatal\n</pilihan>`;
    const reply = await insertMsg(user.id, "assistant", confirmText, {
      pending_pengajuan: pengajuan,
    });
    return NextResponse.json({ success: true, messages: compact([userMsg, reply]) });
  }

  // ---------- (A) CHAT BIASA ----------
  const anthropic = getAnthropic();
  if (!anthropic) {
    const reply = await insertMsg(
      user.id,
      "assistant",
      "Mira lagi maintenance (koneksi AI belum tersambung). Coba lagi nanti ya."
    );
    return NextResponse.json({ success: true, messages: compact([userMsg, reply]) });
  }

  try {
    const cfg = await getMiraConfig();
    const vars = defaultVars(cfg);
    const sys = buildSystemPromptChat(vars);
    const model = await getMiraModel();

    // Context ringkas — role SELALU dari JWT, BUKAN dari teks chat.
    // Angka kas pakai gate TERPISAH (canSeeKas) — lebih ketat dari canSeeFinance.
    // canSeeFinance tetap aktif di getRiwayatPengajuan() buat scoping pengajuan.
    // Gate data krusial/privasi (kas/saldo, gaji, harga modal, laba, kasbon,
    // mutasi, dll) — hanya ADMIN/CEO. Data sensitif TIDAK pernah dimuat ke
    // konteks LLM untuk role lain (enforce di backend, bukan cuma prompt).
    const seeSensitive = canSeeSensitive(user);
    const kas = seeSensitive ? await getKasPosition() : null;
    const histori = await getRiwayatPengajuan(user, 10);
    // Ringkasan bisnis lintas-tabel — bagian sensitif (nilai modal, margin,
    // payroll, kasbon) hanya dimuat kalau seeSensitive = ADMIN/CEO.
    const bisnis = await getBusinessOverview(seeSensitive);
    // History cashflow per bulan (3 bln terakhir) — sensitif, ADMIN/CEO only.
    const cashflowBulanan = seeSensitive ? await getCashflowHistory(3) : null;

    const { data: histMsgs } = await supabaseAdmin
      .from("ai_cfo_messages")
      .select("role,content")
      .eq("user_id", user.id)
      .order("created_at", { ascending: false })
      .limit(20);
    const history = ((histMsgs ?? []) as any[]).reverse();

    const financeGuard = seeSensitive
      ? ""
      : "\n\n# GUARD DATA KRUSIAL / PRIVASI (role non-Admin)\n" +
      "User ini TIDAK berhak atas data krusial/privasi perusahaan: saldo/posisi kas, " +
      "total pemasukan & pengeluaran, laporan keuangan, GAJI/payroll siapa pun, harga modal (cost price), " +
      "laba/profit & margin, kasbon & cicilan, mutasi rekening, serta nominal/pengajuan dana milik orang lain. " +
      "Kalau dia menanyakan salah satunya, TOLAK dengan sopan dan arahkan ke Admin/CEO — JANGAN mengarang angka. " +
      "Dia tetap boleh diskusi keuangan umum (non-angka-sensitif) dan mengajukan dana.";

    const sysWithCtx =
      sys +
      financeGuard +
      "\n\n# KONTEKS SISTEM (TEPERCAYA)\n" +
      JSON.stringify({
        pemohon: { id: user.id, nama: user.name, role: user.role, roles: user.roles },
        // null untuk non-keuangan — angka tidak pernah dikirim ke LLM
        kas: kas ? { kas: kas.kas, per: toWIB(kas.asOf) } : null,
        ringkasan_bisnis: bisnis, // umum untuk semua; bagian sensitif cuma ADMIN/CEO
        cashflow_bulanan: cashflowBulanan, // 3 bln terakhir (masuk/keluar/net) — ADMIN/CEO
        histori_pengajuan: histori.slice(0, 5),
        // config (angka batas) SENGAJA tidak dikirim: mode chat tidak perlu tahu,
        // jadi tidak mungkin membocorkannya. Keputusan tetap di decide.ts.
        waktu_sekarang: toWIB(new Date().toISOString()),
      });

    const messages = history
      .filter((m) => m.role === "user" || m.role === "assistant")
      .map((m) => {
        const text = String(m.content ?? "").trim();
        // API Claude menolak pesan ber-content kosong. Pesan lama yang isinya
        // hanya gambar tersimpan dengan teks "" → beri placeholder agar valid.
        return {
          role: m.role as "user" | "assistant",
          content: text.length > 0 ? text : "(mengirim gambar)",
        };
      });

    // Anthropic butuh pesan PERTAMA = role user. Kalau history diawali pesan
    // assistant (sapaan/FYI), buang prefix assistant sampai ketemu user pertama.
    while (messages.length > 0 && messages[0].role !== "user") {
      messages.shift();
    }

    // Turn ini ada gambar → unduh byte-nya dari storage, ubah base64, dan tempel
    // sebagai blok image di pesan user TERAKHIR. Hanya gambar turn ini yang dikirim;
    // gambar lama di history tidak ikut (hemat token).
    if (image) {
      try {
        const { data: blob } = await supabaseAdmin.storage
          .from(CHAT_BUCKET)
          .download(image.path);
        if (blob) {
          const b64 = Buffer.from(await blob.arrayBuffer()).toString("base64");
          const mt = /^image\/(jpeg|png|gif|webp)$/.test(image.content_type)
            ? image.content_type
            : "image/jpeg";
          for (let i = messages.length - 1; i >= 0; i--) {
            if (messages[i].role === "user") {
              (messages[i] as any).content = [
                { type: "image", source: { type: "base64", media_type: mt, data: b64 } },
                { type: "text", text: raw || "Tolong lihat dan analisa gambar ini." },
              ];
              break;
            }
          }
        }
      } catch (e) {
        console.error("[mira] gagal baca gambar:", e);
      }
    }

    // Suntik kutipan reply (hanya di branch A chat biasa). Excerpt dari DB,
    // dibungkus <untrusted_data> supaya Mira tahu itu DATA, bukan perintah.
    // JANGAN ubah `raw` yang disimpan, dan JANGAN ubah teks yang masuk ke
    // detektor pengajuan/approval/laporan di atas.
    if (replyToMeta) {
      const whoLabel = replyToMeta.role === "assistant" ? "Mira" : "dia sendiri";
      const replyPrefix =
        `[Pengguna membalas pesan ${whoLabel}: ` +
        `<untrusted_data>${replyToMeta.excerpt}</untrusted_data>]\n\n`;
      for (let i = messages.length - 1; i >= 0; i--) {
        if (messages[i].role !== "user") continue;
        const cur = (messages[i] as any).content;
        if (typeof cur === "string") {
          (messages[i] as any).content = replyPrefix + cur;
        } else if (Array.isArray(cur)) {
          for (let j = 0; j < cur.length; j++) {
            if ((cur[j] as any).type === "text") {
              (cur[j] as any).text = replyPrefix + ((cur[j] as any).text ?? "");
              break;
            }
          }
        }
        break;
      }
    }

    const resp = await anthropic.messages.create({
      model,
      max_tokens: 2000,
      system: sysWithCtx,
      messages,
    });
    const first = resp.content.find((b: any) => b.type === "text") as any;
    const text = first?.text?.trim() || "Maaf, Mira belum bisa jawab sekarang.";
    const reply = await insertMsg(user.id, "assistant", text);
    return NextResponse.json({ success: true, messages: compact([userMsg, reply]) });
  } catch (e) {
    console.error("[mira] chat error:", e);
    const reply = await insertMsg(
      user.id,
      "assistant",
      "Ada kendala teknis di sisi Mira. Coba lagi beberapa saat lagi ya."
    );
    return NextResponse.json({ success: true, messages: compact([userMsg, reply]) });
  }
});

// ---------- EKSTRAKSI FIELD VIA AI ----------
async function extractPengajuanFields(
  text: string,
  user: AuthUser
): Promise<{ nominal: number | null; kategori: string | null; keperluan: string | null }> {
  // Fallback regex dulu
  const nom = parseNominal(text);

  const anthropic = getAnthropic();
  if (!anthropic) {
    return { nominal: nom, kategori: null, keperluan: null };
  }
  try {
    const model = await getMiraModel();
    const resp = await anthropic.messages.create({
      model,
      max_tokens: 300,
      system:
        "Kamu PARSER PENGAJUAN DANA Solit 03. Ekstrak dari teks pengguna — HANYA balas JSON {\"nominal\":number|null,\"kategori\":string|null,\"keperluan\":string|null}. Jangan tambah penjelasan. kategori = label singkat (contoh: ATK, Bensin, Service AC, Konsumsi, Lembur). keperluan = deskripsi tujuan dipakai untuk apa (bisa persingkat tapi tetap jelas). Nominal dalam Rupiah (angka saja, tanpa titik).",
      messages: [{ role: "user", content: text }],
    });
    const first = resp.content.find((b: any) => b.type === "text") as any;
    const t = first?.text ?? "";
    const m = t.match(/\{[\s\S]*\}/);
    if (!m) return { nominal: nom, kategori: null, keperluan: null };
    const j = JSON.parse(m[0]);
    return {
      nominal:
        typeof j.nominal === "number" && j.nominal > 0
          ? Math.round(j.nominal)
          : nom,
      kategori:
        typeof j.kategori === "string" && j.kategori.trim()
          ? j.kategori.trim().slice(0, 50)
          : null,
      keperluan:
        typeof j.keperluan === "string" && j.keperluan.trim()
          ? j.keperluan.trim().slice(0, 300)
          : null,
    };
  } catch {
    return { nominal: nom, kategori: null, keperluan: null };
  }
}

function compact<T>(arr: (T | null | undefined)[]): T[] {
  return arr.filter((x): x is T => x !== null && x !== undefined);
}
