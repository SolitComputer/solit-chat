-- Migration: pesan sistem anggota grup ("X menambahkan Y", "X mengeluarkan Y", "Y keluar").
-- Jalankan SETELAH 2026-12-29_group_events.sql & 2026-12-29_group_events_rename.sql.
-- Aman dijalankan berulang. ADDITIVE ONLY — cuma menyentuh tabel baru
-- chat_group_events (khusus Solit Chat, tidak dibaca POS).
-- JALANKAN MANUAL di Supabase SQL Editor.

-- Anggota yang ditambah / dikeluarkan (detail = namanya saat itu).
alter table chat_group_events add column if not exists target_id uuid;

alter table chat_group_events drop constraint if exists chat_group_events_event_type_check;
alter table chat_group_events
  add constraint chat_group_events_event_type_check
  check (event_type in (
    'avatar_changed', 'avatar_removed', 'name_changed',
    'member_added', 'member_removed', 'member_left'
  ));
