-- Migration: idempotency log untuk cron Laporan Keuangan Mingguan Mira.
-- Aman dijalankan berulang (semua pakai IF NOT EXISTS).
-- JALANKAN MANUAL di Supabase SQL Editor (bukan otomatis dari app).

-- Satu baris per minggu kerja yang laporan-nya sudah dikirim.
-- week_start = tanggal Senin WIB (00:00) rentang laporan itu.
-- Kalau cron nembak 2x di hari yang sama, upsert tidak membuat duplikat
-- dan route langsung skip pengiriman.
create table if not exists mira_weekly_reports (
  week_start   date        primary key,
  week_end     date        not null,
  recipients   int         not null default 0,
  summary      jsonb,
  created_at   timestamptz not null default now()
);

create index if not exists idx_mira_weekly_reports_created_at
  on mira_weekly_reports (created_at desc);
