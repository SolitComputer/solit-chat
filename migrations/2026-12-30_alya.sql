-- Migration: tabel pesan Alya (AI asisten Akuntansi).
-- Aman dijalankan berulang (IF NOT EXISTS). ADDITIVE ONLY.
-- JALANKAN MANUAL di Supabase SQL Editor (bukan dari app), SEBELUM deploy.
--
-- Dampak ke POS: NIHIL. Tabel baru, tidak mengubah tabel yang sudah ada.

create table if not exists alya_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  role text not null check (role in ('user', 'assistant')),
  content text not null,
  metadata jsonb,           -- alat yang dipakai & status jawaban (tanpa angka)
  created_at timestamptz not null default now()
);

create index if not exists idx_alya_messages_user_created
  on alya_messages (user_id, created_at desc);

-- RLS aktif TANPA policy: hanya service_role (API server) yang bisa mengakses.
-- Isinya angka laba & kas, jadi tidak boleh terbaca lewat anon key.
alter table alya_messages enable row level security;
