-- Migration: pesan sistem "X mengubah nama grup menjadi ...".
-- Jalankan SETELAH migrations/2026-12-29_group_events.sql.
-- Aman dijalankan berulang. ADDITIVE ONLY — cuma menyentuh tabel baru
-- chat_group_events (khusus Solit Chat, tidak dibaca POS).
-- JALANKAN MANUAL di Supabase SQL Editor.

-- Detail event (untuk ganti nama: nama grup yang baru).
alter table chat_group_events add column if not exists detail text;

-- Izinkan tipe event baru 'name_changed'.
alter table chat_group_events drop constraint if exists chat_group_events_event_type_check;
alter table chat_group_events
  add constraint chat_group_events_event_type_check
  check (event_type in ('avatar_changed', 'avatar_removed', 'name_changed'));
