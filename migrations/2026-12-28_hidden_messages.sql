-- Migration: "Hapus untuk saya" (sembunyikan pesan per-user).
-- Aman dijalankan berulang (IF NOT EXISTS). ADDITIVE ONLY.
-- JALANKAN MANUAL di Supabase SQL Editor (bukan otomatis dari app).
--
-- Dampak ke POS: NIHIL. Tabel baru khusus Solit Chat; pesan aslinya di
-- messages / group_messages TIDAK diubah (lawan bicara & POS tetap melihatnya).
-- "Hapus untuk semua orang" tetap pakai mekanisme lama (is_deleted = true).

create table if not exists chat_hidden_messages (
  user_id uuid not null,
  message_type text not null check (message_type in ('dm', 'group')),
  message_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (user_id, message_type, message_id)
);

create index if not exists idx_chat_hidden_user_created
  on chat_hidden_messages (user_id, created_at desc);
