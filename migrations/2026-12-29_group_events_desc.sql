-- Migration: pesan sistem "X membuat grup ..." & "X mengubah/menghapus deskripsi grup".
-- Jalankan SETELAH migrasi 2026-12-29_group_events*.sql sebelumnya.
-- Aman dijalankan berulang. ADDITIVE ONLY — cuma menyentuh tabel baru
-- chat_group_events (khusus Solit Chat, tidak dibaca POS). Kolom
-- chat_groups.description SUDAH ADA (dipakai ulang, tidak diubah).
-- JALANKAN MANUAL di Supabase SQL Editor.

alter table chat_group_events drop constraint if exists chat_group_events_event_type_check;
alter table chat_group_events
  add constraint chat_group_events_event_type_check
  check (event_type in (
    'avatar_changed', 'avatar_removed', 'name_changed',
    'member_added', 'member_removed', 'member_left',
    'owner_added', 'owner_removed',
    'group_created', 'description_changed', 'description_removed'
  ));
