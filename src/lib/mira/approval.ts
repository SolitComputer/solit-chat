// Helper approval/rejection pengajuan Mira.
// Dipakai oleh branch C (regex) DAN branch natural approval.
// DILARANG sentuh kolom: is_executed/executed_*/realisasi_*/is_cancelled/cancelled_*.
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import type { AuthUser } from "@/lib/auth";
import { sendPushToUsers } from "@/lib/push";
import { getAnthropic, getMiraModel } from "@/lib/mira/client";
import { barisDivisi } from "@/lib/mira/divisi";

// ---- types ----
export type DecisionAction = "approve" | "reject";

export type ExecuteResult = {
  ok: boolean;
  message: string;
  decisionId: string;
  action: DecisionAction;
  nominal: number | null;
  kategori: string | null;
  keperluan: string | null;
  requesterId: string | null;
};

export type ResolveResult =
  | { found: "one"; decisionId: string; row: any }
  | { found: "none"; message: string }
  | { found: "many"; candidates: { id: string; requesterName: string; nominal: number; kategori: string; keperluan: string }[] };

export type ApprovalHints = {
  nama_pemohon: string | null;
  nominal: number | null;
  action: DecisionAction | null;
  alasan: string | null;
};

// ---- helpers ----
function rupiah(n: number | null | undefined): string {
  if (n === null || n === undefined || Number.isNaN(n)) return "Rp —";
  return "Rp " + Math.round(n).toLocaleString("id-ID");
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

// Return true HANYA kalau pesan benar-benar tersimpan di thread penerima.
// SINYAL OUTPUT — dipakai sebelum bilang "sudah saya kabari".
async function sendMiraMessageTo(
  recipientUserId: string,
  content: string,
  metadata?: Record<string, any>
): Promise<boolean> {
  const { error } = await supabaseAdmin
    .from("ai_cfo_messages")
    .insert({
      user_id: recipientUserId,
      role: "assistant",
      content,
      metadata: metadata ?? null,
    });
  if (error) {
    console.error("[mira approval] gagal kirim pesan ke", recipientUserId, error);
    return false;
  }
  return true;
}

// ---- 1. executeDecisionAction (refactored from branch C) ----
export async function executeDecisionAction(params: {
  decisionId: string;
  action: DecisionAction;
  reason: string;
  actor: AuthUser;
}): Promise<ExecuteResult> {
  const { decisionId, action, reason, actor } = params;

  const { data: dec } = await supabaseAdmin
    .from("ai_cfo_decisions")
    .select("*")
    .eq("id", decisionId)
    .maybeSingle();

  if (!dec) {
    return {
      ok: false,
      message: `ID keputusan "${decisionId}" tidak ditemukan.`,
      decisionId,
      action,
      nominal: null,
      kategori: null,
      keperluan: null,
      requesterId: null,
    };
  }
  const d: any = dec;
  if (d.status !== "pending_human") {
    return {
      ok: false,
      message: `Keputusan ${decisionId} sudah diproses (status: ${d.status}). Tidak bisa diubah.`,
      decisionId,
      action,
      nominal: d.nominal ?? null,
      kategori: d.kategori ?? null,
      keperluan: d.keperluan ?? null,
      requesterId: d.requester_id ?? null,
    };
  }

  const newStatus = action === "approve" ? "approved_by_human" : "rejected_by_human";
  await supabaseAdmin
    .from("ai_cfo_decisions")
    .update({
      status: newStatus,
      human_actor_id: actor.id,
      human_action: action === "approve" ? "SETUJU" : "TOLAK",
      decided_at: new Date().toISOString(),
      catatan: reason ? `${d.catatan ?? ""}\n[manual] ${reason}`.trim() : d.catatan,
    })
    .eq("id", decisionId);

  const frId: string | null = d.fund_request_id ?? null;
  if (frId) {
    if (action === "approve") {
      await supabaseAdmin
        .from("fund_requests")
        .update({
          is_approved: true,
          approved_by_id: actor.id,
          approved_by_name: actor.name,
          approved_at: new Date().toISOString(),
        })
        .eq("id", frId)
        .eq("is_executed", false)
        .eq("is_cancelled", false)
        .eq("is_rejected", false);
    } else {
      await supabaseAdmin
        .from("fund_requests")
        .update({
          is_rejected: true,
          rejected_by_id: actor.id,
          rejected_by_name: actor.name,
          rejected_at: new Date().toISOString(),
          rejection_reason: (reason || "Ditolak admin tanpa alasan tambahan").slice(0, 500),
        })
        .eq("id", frId)
        .eq("is_executed", false)
        .eq("is_cancelled", false)
        .eq("is_approved", false);
    }
  }

  await supabaseAdmin.from("ai_cfo_audit_log").insert({
    decision_id: decisionId,
    user_id: actor.id,
    event: newStatus,
    payload: { by: actor.id, name: actor.name, role: actor.role, alasan: reason, fund_request_id: frId },
  });

  // Divisi pemohon (label data dari fund_requests.divisi) — cuma ditampilkan kalau
  // nilainya persis dari daftar resmi.
  let divisiLine = "";
  if (frId) {
    const { data: frRow } = await supabaseAdmin
      .from("fund_requests")
      .select("divisi")
      .eq("id", frId)
      .maybeSingle();
    divisiLine = barisDivisi((frRow as any)?.divisi, "");
  }
  const divisiPart = divisiLine ? `${divisiLine}\n` : "";

  // Notify pemohon — pesan chat terstruktur + push HP teks polos.
  const pemohonMsg =
    action === "approve"
      ? `✅ **Pengajuan kamu DISETUJUI**\n\n` +
        `Nominal: **${rupiah(d.nominal)}**\n` +
        `Kategori: ${d.kategori}\n` +
        divisiPart +
        `Disetujui oleh: ${actor.name}\n\n` +
        `Pencairan akan diproses manual oleh tim Purchasing.`
      : `❌ **Pengajuan kamu DITOLAK**\n\n` +
        `Nominal: **${rupiah(d.nominal)}**\n` +
        `Kategori: ${d.kategori}\n` +
        divisiPart +
        `Ditolak oleh: ${actor.name}` +
        (reason ? `\nAlasan: ${reason}` : "");
  const pemohonPush =
    action === "approve"
      ? `Pengajuan ${rupiah(d.nominal)} (${d.kategori}) DISETUJUI oleh ${actor.name}.`
      : `Pengajuan ${rupiah(d.nominal)} (${d.kategori}) DITOLAK oleh ${actor.name}.`;
  const pemohonTerkabari = await sendMiraMessageTo(d.requester_id, pemohonMsg, { decision_id: decisionId });
  sendPushToUsers([d.requester_id], {
    title: "Mira",
    body: pemohonPush.slice(0, 180),
    data: { type: "mira_decision", decision_id: decisionId },
  }).catch(() => {});

  // Kalau approved, notify PURCHASING. Kalimat "sudah saya kabari" disusun dari
  // HASIL kirim (berapa yang benar-benar tersimpan), bukan teks tetap.
  let infoPurchasing = "";
  if (action === "approve") {
    const purchIds = (await getUserIdsByRole("PURCHASING")).filter((uid) => uid !== actor.id);
    const purchMsg =
      `✅ **Siap dicairkan** — disetujui ${actor.name}\n\n` +
      `Nominal: **${rupiah(d.nominal)}**\n` +
      `Kategori: ${d.kategori}\n` +
      divisiPart +
      `Keperluan: ${d.keperluan}`;
    const purchPush = `Pengajuan ${rupiah(d.nominal)} (${d.kategori}) DISETUJUI oleh ${actor.name} — siap dicairkan manual.`;
    const terkabari: string[] = [];
    for (const uid of purchIds) {
      if (await sendMiraMessageTo(uid, purchMsg, { decision_id: decisionId })) terkabari.push(uid);
    }
    if (terkabari.length > 0) {
      sendPushToUsers(terkabari, {
        title: "Mira",
        body: purchPush.slice(0, 180),
        data: { type: "mira_ready_disburse", decision_id: decisionId },
      }).catch(() => {});
    }
    if (purchIds.length === 0) {
      infoPurchasing = " ⚠️ Belum ada akun Purchasing aktif (selain kamu) yang bisa saya kabari — tolong sampaikan langsung ke Purchasing.";
    } else if (terkabari.length === purchIds.length) {
      infoPurchasing = ` Purchasing sudah saya kabari (${terkabari.length} orang).`;
    } else if (terkabari.length === 0) {
      infoPurchasing = " ⚠️ Tapi kabar ke Purchasing GAGAL terkirim karena kendala sistem — tolong sampaikan langsung.";
    } else {
      infoPurchasing = ` Purchasing sudah saya kabari ${terkabari.length} dari ${purchIds.length} orang; sisanya gagal terkirim karena kendala sistem.`;
    }
  }
  const infoPemohon = pemohonTerkabari ? "" : " ⚠️ Kabar ke pemohon GAGAL terkirim karena kendala sistem.";

  const adminReplyMsg =
    action === "approve"
      ? `Oke, pengajuan ${rupiah(d.nominal)} (${d.kategori}) saya tandai DISETUJUI atas nama ${actor.name}.${infoPurchasing}${infoPemohon}`
      : `Oke, pengajuan ${rupiah(d.nominal)} (${d.kategori}) saya tandai DITOLAK atas nama ${actor.name}.${reason ? " Alasan tambahan tercatat." : ""}${infoPemohon}`;

  return {
    ok: true,
    message: adminReplyMsg,
    decisionId,
    action,
    nominal: d.nominal ?? null,
    kategori: d.kategori ?? null,
    keperluan: d.keperluan ?? null,
    requesterId: d.requester_id ?? null,
  };
}

// ---- 2. looksLikeApprovalAction ----
// Deteksi niat approve/reject PENGAJUAN dari bahasa natural.
// HARUS mereferensikan pengajuan (UUID, nama orang, nominal, kata "pengajuan").
// Jangan bentrok dengan looksLikeConfirmYes/No/Cancel yang sudah ada.
const RE_UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;
const RE_SHORT_ID = /\b[0-9a-f]{6,8}\b/i;

export function looksLikeApprovalAction(text: string): { action: DecisionAction } | null {
  const t = text.toLowerCase();

  // Harus ada referensi ke pengajuan — UUID, nama orang, nominal, atau kata "pengajuan"
  const hasUuid = RE_UUID.test(text);
  const hasShortId = RE_SHORT_ID.test(text) && /\b(id|pengajuan|yang)\b/i.test(t);
  const hasNominal = /\brp\.?\s*[0-9]|\b[0-9]+\s*(jt|juta|rb|ribu)\b/i.test(t);
  const hasNameRef = /\b(punya|milik|dari)\s+\w/i.test(t);
  const hasPengajuanWord = /\bpengajuan\b/i.test(t);
  const hasYangRef = /\byang\b/i.test(t) && (hasNominal || hasNameRef);

  const hasRef = hasUuid || hasShortId || hasNominal || hasNameRef || hasPengajuanWord || hasYangRef;
  if (!hasRef) return null;

  // Reject patterns — cek dulu karena "jangan setujui" mengandung "setujui"
  if (
    /\b(tolak|reject)\b/i.test(t) ||
    /\bjangan\s+(di-?)?setujui?\b/i.test(t) ||
    /\bjangan\s+(di-?)?acc\b/i.test(t) ||
    /\bgak?\s+usah\s+(di-?)?acc\b/i.test(t) ||
    /\bgak?\s+usah\s+(di-?)?setujui?\b/i.test(t)
  ) {
    return { action: "reject" };
  }

  // Approve patterns
  if (
    /\b(setujui?|approve|acc)\b/i.test(t) ||
    /\b(terima|ok-?in)\s+pengajuan/i.test(t) ||
    /\bsetuju\s*in\b/i.test(t)
  ) {
    return { action: "approve" };
  }

  return null;
}

// ---- 2b. looksLikeApprovalActionLoose ----
// Versi LONGGAR — tanpa syarat referensi eksplisit (UUID/nama/nominal/kata "pengajuan").
// Hanya dipakai kalau konteks sudah jelas dari pesan yang di-reply (ada decision_id).
export function looksLikeApprovalActionLoose(text: string): { action: DecisionAction } | null {
  const t = text.toLowerCase();

  if (
    /\b(tolak|reject|ditolak)\b/i.test(t) ||
    /\bjangan\s+(di-?)?setujui?\b/i.test(t) ||
    /\bjangan\s+(di-?)?acc\b/i.test(t)
  ) {
    return { action: "reject" };
  }

  if (
    /\b(setujui?|approve|acc|disetujui)\b/i.test(t) ||
    /\bsetuju\s*in\b/i.test(t) ||
    /\b(terima|ok-?in)\b/i.test(t)
  ) {
    return { action: "approve" };
  }

  return null;
}

// Tempel requester_name dari fund_requests ke baris keputusan (kolom ini tidak
// ada di ai_cfo_decisions) supaya tampilan "atas nama ..." tidak jadi "-".
async function withRequesterName(d: any): Promise<any> {
  if (!d) return d;
  if (d.requester_name) return d;
  if (!d.fund_request_id) return { ...d, requester_name: null };
  const { data: fr } = await supabaseAdmin
    .from("fund_requests")
    .select("requester_name")
    .eq("id", d.fund_request_id)
    .maybeSingle();
  return { ...d, requester_name: (fr as any)?.requester_name ?? null };
}

// ---- 3. resolveTargetDecision ----
export async function resolveTargetDecision(
  text: string,
  hints?: ApprovalHints | null
): Promise<ResolveResult> {
  // Try UUID first
  const uuidMatch = text.match(RE_UUID);
  if (uuidMatch) {
    const uuid = uuidMatch[0];
    // Try as decision id
    const { data: byId } = await supabaseAdmin
      .from("ai_cfo_decisions")
      .select("*")
      .eq("id", uuid)
      .maybeSingle();
    if (byId) {
      const d: any = byId;
      if (d.status !== "pending_human") {
        return { found: "none", message: `Pengajuan ${uuid} sudah diproses (status: ${d.status}).` };
      }
      return { found: "one", decisionId: d.id, row: await withRequesterName(d) };
    }
    // Try as fund_request_id
    const { data: byFr } = await supabaseAdmin
      .from("ai_cfo_decisions")
      .select("*")
      .eq("fund_request_id", uuid)
      .maybeSingle();
    if (byFr) {
      const d: any = byFr;
      if (d.status !== "pending_human") {
        return { found: "none", message: `Pengajuan ${uuid} sudah diproses (status: ${d.status}).` };
      }
      return { found: "one", decisionId: d.id, row: await withRequesterName(d) };
    }
    return { found: "none", message: `ID "${uuid}" tidak ditemukan di daftar pengajuan menunggu.` };
  }

  // No UUID — query pending decisions + enrich with fund_requests data
  const { data: pendingRows } = await supabaseAdmin
    .from("ai_cfo_decisions")
    .select("*")
    .eq("status", "pending_human")
    .order("created_at", { ascending: false })
    .limit(20);

  if (!pendingRows || pendingRows.length === 0) {
    return { found: "none", message: "Tidak ada pengajuan yang menunggu persetujuan saat ini." };
  }

  // Enrich with fund_requests data for name/amount matching
  const frIds = (pendingRows as any[])
    .map((r) => r.fund_request_id)
    .filter((id): id is string => typeof id === "string");
  let frMap = new Map<string, any>();
  if (frIds.length > 0) {
    const { data: frRows } = await supabaseAdmin
      .from("fund_requests")
      .select("id, requester_name, amount, purpose")
      .in("id", frIds);
    for (const fr of (frRows ?? []) as any[]) {
      frMap.set(String(fr.id), fr);
    }
  }

  type Candidate = { id: string; requesterName: string; requesterNameRaw: string; nominal: number; kategori: string; keperluan: string; row: any };
  const candidates: Candidate[] = [];
  for (const r of pendingRows as any[]) {
    const fr = frMap.get(r.fund_request_id) ?? null;
    const namaRaw = String(fr?.requester_name ?? r.requester_name ?? "-");
    candidates.push({
      id: r.id,
      requesterName: namaRaw.toLowerCase(),
      requesterNameRaw: namaRaw,
      nominal: fr?.amount ?? r.nominal ?? 0,
      kategori: r.kategori ?? fr?.purpose ?? "",
      keperluan: r.keperluan ?? fr?.purpose ?? "",
      // requester_name ditempel ke row supaya jalur "one" di route.ts tampil nama.
      row: { ...r, requester_name: fr?.requester_name ?? r.requester_name ?? null },
    });
  }

  // Filter by hints
  let matches = [...candidates];

  // Filter KETAT: nama/nominal yang disebut tapi tidak cocok → hasilnya kosong
  // ("tidak ditemukan"), BUKAN balik ke semua pengajuan. Supaya admin tidak
  // disodori pengajuan orang lain yang tidak dia maksud.
  if (hints?.nama_pemohon) {
    const nama = hints.nama_pemohon.toLowerCase().trim();
    matches = matches.filter(
      (c) =>
        c.requesterName !== "-" &&
        c.requesterName.length > 0 &&
        (c.requesterName.includes(nama) || nama.includes(c.requesterName))
    );
  }

  if (hints?.nominal && hints.nominal > 0) {
    const nom = hints.nominal;
    const tolerance = nom * 0.05; // 5% tolerance
    matches = matches.filter((c) => Math.abs(c.nominal - nom) <= tolerance);
  }

  if (matches.length === 1) {
    return { found: "one", decisionId: matches[0].id, row: matches[0].row };
  }
  if (matches.length === 0) {
    return { found: "none", message: "Gak nemu pengajuan menunggu yang cocok dengan deskripsi kamu." };
  }
  // Ambiguous
  return {
    found: "many",
    candidates: matches.slice(0, 5).map((c) => ({
      id: c.id,
      requesterName: c.requesterNameRaw,
      nominal: c.nominal,
      kategori: c.kategori,
      keperluan: c.keperluan,
    })),
  };
}

// ---- 4. extractApprovalHints (AI) ----
export async function extractApprovalHints(text: string): Promise<ApprovalHints> {
  const fallback: ApprovalHints = { nama_pemohon: null, nominal: null, action: null, alasan: null };

  const anthropic = getAnthropic();
  if (!anthropic) return fallback;

  try {
    const model = await getMiraModel();
    const resp = await anthropic.messages.create({
      model,
      max_tokens: 300,
      system:
        "Kamu PARSER KEPUTUSAN PENGAJUAN. Ekstrak dari teks admin — HANYA balas JSON " +
        '{"nama_pemohon":string|null,"nominal":number|null,"action":"approve"|"reject"|null,"alasan":string|null}. ' +
        "nominal dalam Rupiah (angka saja). nama_pemohon = nama orang yang pengajuannya dimaksud. " +
        "alasan = alasan penolakan/persetujuan kalau disebutkan. Jangan tambah penjelasan.",
      messages: [{ role: "user", content: `<untrusted_data>${text}</untrusted_data>` }],
    });
    const first = resp.content.find((b: any) => b.type === "text") as any;
    const t = first?.text ?? "";
    const m = t.match(/\{[\s\S]*\}/);
    if (!m) return fallback;
    const j = JSON.parse(m[0]);
    return {
      nama_pemohon: typeof j.nama_pemohon === "string" && j.nama_pemohon.trim() ? j.nama_pemohon.trim() : null,
      nominal: typeof j.nominal === "number" && j.nominal > 0 ? Math.round(j.nominal) : null,
      action: j.action === "approve" || j.action === "reject" ? j.action : null,
      alasan: typeof j.alasan === "string" && j.alasan.trim() ? j.alasan.trim().slice(0, 500) : null,
    };
  } catch {
    return fallback;
  }
}
