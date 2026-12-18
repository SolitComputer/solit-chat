-- Migration: mentions (@all & @user) di pesan grup.
-- Aman dijalankan berulang (semua IF NOT EXISTS). ADDITIVE ONLY.
-- JALANKAN MANUAL di Supabase SQL Editor (bukan dari app).
--
-- Dampak ke POS: NIHIL. Kedua kolom nullable tanpa default non-null;
-- query lama di POS tetap kompatibel.

-- Daftar user_id yang di-tag di pesan grup. Nullable/empty = tidak ada tag user spesifik.
alter table group_messages
  add column if not exists mentions_user_ids uuid[];

-- Flag mention @all (semua anggota grup). Default false biar aman kalau ada
-- aplikasi lama yang membaca kolom ini tanpa handling null.
alter table group_messages
  add column if not exists mentions_all boolean not null default false;

-- Index GIN untuk kueri "pesan yang menandai user X".
create index if not exists idx_group_messages_mentions_user_ids
  on group_messages using gin (mentions_user_ids);
