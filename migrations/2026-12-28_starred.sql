-- Migration: Pesan Berbintang (starred messages) — per-user.
-- Aman dijalankan berulang (IF NOT EXISTS). ADDITIVE ONLY.
-- JALANKAN MANUAL di Supabase SQL Editor (bukan otomatis dari app).
--
-- Dampak ke POS: NIHIL. Tabel baru khusus Solit Chat; tabel messages &
-- group_messages TIDAK diubah sama sekali.

create table if not exists chat_starred_messages (
  user_id uuid not null,
  message_type text not null check (message_type in ('dm', 'group')),
  message_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, message_type, message_id)
);

-- Daftar "Pesan Berbintang" per user, terbaru dulu.
create index if not exists idx_chat_starred_user_created
  on chat_starred_messages (user_id, created_at desc);
