-- Migration: pesan sistem grup ("X mengubah foto grup ini").
-- Aman dijalankan berulang (IF NOT EXISTS). ADDITIVE ONLY.
-- JALANKAN MANUAL di Supabase SQL Editor (bukan otomatis dari app).
--
-- Dampak ke POS: NIHIL. Tabel baru khusus Solit Chat. Sengaja TIDAK disimpan
-- di group_messages supaya POS (yang baca group_messages) nggak menampilkan
-- event ini sebagai chat biasa.
-- Sebelum SQL ini dijalankan, app tetap jalan normal (event cuma nggak tercatat).

create table if not exists chat_group_events (
  id uuid primary key default gen_random_uuid(),
  group_id uuid not null,
  actor_id uuid,
  actor_name text not null,
  event_type text not null check (event_type in ('avatar_changed', 'avatar_removed')),
  created_at timestamptz not null default now()
);

create index if not exists idx_chat_group_events_group_created
  on chat_group_events (group_id, created_at desc);

-- Cuma diakses server (service_role). RLS ON tanpa policy = anon key nggak bisa baca/tulis.
alter table chat_group_events enable row level security;
