// Cron: Laporan Keuangan Mingguan Mira — jalan Senin pagi WIB.
// Protected via header x-cron-secret === CRON_SECRET (mirror pola CRON_ROUTES POS).
// Hitung rentang MINGGU LALU (Senin 00:00 s/d Minggu 23:59:59 WIB), generate
// narasi via Claude Mira, lalu INSERT satu pesan assistant per penerima
// (role ADMIN, override via RECIPIENT_ROLES) di tabel ai_cfo_messages.
//
// Idempotency: upsert ke mira_weekly_reports (week_start PK). Kalau kolom
// week_start sudah ada → skip pengiriman supaya cron nembak 2x tidak dobel.
import { NextResponse } from "next/server";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import {
  weekRangeWIB,
  computeWeeklyCashflowReport,
  generateWeeklyReportNarration,
} from "@/lib/mira/report";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

// Satu konstanta gampang diubah — tinggal tambah "ACCOUNTING" kalau nanti mau.
const RECIPIENT_ROLES = ["ADMIN"] as const;

function unauthorized(detail?: string) {
  return NextResponse.json({ ok: false, error: detail ?? "Unauthorized" }, { status: 401 });
}

async function handle(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return unauthorized("CRON_SECRET belum di-set di server");
  const provided = req.headers.get("x-cron-secret");
  if (!provided || provided !== secret) return unauthorized("Secret salah");

  const range = weekRangeWIB("lalu");

  // Idempotency check — kalau minggu ini sudah pernah dikirim, skip total.
  const { data: existing } = await supabaseAdmin
    .from("mira_weekly_reports")
    .select("week_start, recipients, created_at")
    .eq("week_start", range.startWIB)
    .maybeSingle();
  if (existing) {
    return NextResponse.json({
      ok: true,
      skipped: true,
      reason: "already_sent",
      range: { start: range.startWIB, end: range.endWIB },
      recipients: (existing as any).recipients ?? 0,
      first_sent_at: (existing as any).created_at ?? null,
    });
  }

  // Ambil daftar penerima (role ADMIN aktif).
  const { data: adminUsers, error: usersErr } = await supabaseAdmin
    .from("users")
    .select("id, name, role, is_active")
    .in("role", RECIPIENT_ROLES as unknown as string[])
    .eq("is_active", true);
  if (usersErr) {
    return NextResponse.json({ ok: false, error: `Gagal ambil admin: ${usersErr.message}` }, { status: 500 });
  }
  const recipients = (adminUsers ?? []) as Array<{ id: string; name: string; role: string }>;
  if (recipients.length === 0) {
    // Tetap log week_start supaya cron hari berikutnya skip — tidak ada admin = tidak ada yang perlu dikirim.
    await supabaseAdmin.from("mira_weekly_reports").upsert({
      week_start: range.startWIB,
      week_end: range.endWIB,
      recipients: 0,
      summary: { note: "no_admin_recipients" },
    });
    return NextResponse.json({
      ok: true,
      skipped: true,
      reason: "no_recipients",
      range: { start: range.startWIB, end: range.endWIB },
    });
  }

  // Hitung agregat SEKALI, narasi SEKALI — isi sama buat semua admin.
  const agg = await computeWeeklyCashflowReport(range);
  const { text, usedFallback } = await generateWeeklyReportNarration(agg);
  const header = `📊 **Laporan Keuangan Mingguan Mira** — ${range.startWIB} s/d ${range.endWIB} (WIB)\n\n`;
  const fullText = header + text;

  // Insert satu baris per admin di ai_cfo_messages (percakapan Mira masing2).
  const rows = recipients.map((u) => ({
    user_id: u.id,
    role: "assistant" as const,
    content: fullText,
    metadata: {
      source: "weekly_report_cron",
      range_start: range.startWIB,
      range_end: range.endWIB,
      used_fallback: usedFallback,
      totals: {
        masuk: agg.current.totalMasuk,
        keluar: agg.current.totalKeluar,
        net: agg.current.net,
      },
    },
  }));
  const { error: insErr } = await supabaseAdmin.from("ai_cfo_messages").insert(rows);
  if (insErr) {
    return NextResponse.json(
      { ok: false, error: `Gagal insert pesan: ${insErr.message}` },
      { status: 500 }
    );
  }

  // Tandai minggu ini sudah dikirim (idempotency).
  await supabaseAdmin.from("mira_weekly_reports").upsert({
    week_start: range.startWIB,
    week_end: range.endWIB,
    recipients: recipients.length,
    summary: {
      used_fallback: usedFallback,
      totals: {
        masuk: agg.current.totalMasuk,
        keluar: agg.current.totalKeluar,
        net: agg.current.net,
      },
    },
  });

  return NextResponse.json({
    ok: true,
    sent: true,
    range: { start: range.startWIB, end: range.endWIB },
    recipients: recipients.length,
    used_fallback: usedFallback,
  });
}

// Support POST (default) dan GET (mudahin manual curl kalau perlu).
export async function POST(req: Request) {
  return handle(req);
}
export async function GET(req: Request) {
  return handle(req);
}
