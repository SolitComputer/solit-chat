-- Migration: melody_audit_log — jejak relay perintah CEO/ADMIN ke KEPALA divisi.
-- Aman dijalankan berulang (semua IF NOT EXISTS). ADDITIVE ONLY.
-- JALANKAN MANUAL di Supabase SQL Editor (bukan otomatis dari app).
--
-- Dampak ke POS: NIHIL. Tabel baru khusus Solit Chat (Melody) — tidak menyentuh
-- ai_ceo_*, ai_cfo_*, atau tabel POS lainnya. Melody hanya INSERT ke sini saat
-- menyampaikan arahan CEO ke kepala divisi; tidak ada kolom yang di-UPDATE.

create table if not exists melody_audit_log (
  id uuid primary key default gen_random_uuid(),
  commander_id uuid not null,          -- user.id CEO/Admin yang memerintahkan (dari JWT)
  commander_name text not null,        -- user.name snapshot saat relay dieksekusi
  command_text text not null,          -- raw perintah asli CEO/Admin (audit bukti wewenang)
  target_role text not null,           -- role KEPALA target (bisa koma-separated kalau >1)
  recipient_ids jsonb not null default '[]'::jsonb,  -- array user.id penerima aktual
  message_sent text not null,          -- isi pesan hasil susunan Melody yang dikirim
  created_at timestamptz not null default now()
);

create index if not exists idx_melody_audit_log_commander_created
  on melody_audit_log (commander_id, created_at desc);

create index if not exists idx_melody_audit_log_target_role
  on melody_audit_log (target_role);
