-- Migration: "Tandai belum dibaca" + "Bisukan notifikasi" per chat/grup (per-user).
-- Aman dijalankan berulang (IF NOT EXISTS). ADDITIVE ONLY.
-- JALANKAN MANUAL di Supabase SQL Editor (bukan otomatis dari app).
--
-- Dampak ke POS: NIHIL. chat_conversation_states adalah tabel khusus Solit Chat
-- (dibuat di migrasi 2026-12-17). Dua kolom baru nullable tanpa default.

-- Diisi waktu user pilih "Tandai belum dibaca"; dikosongkan lagi otomatis saat chat dibuka.
alter table chat_conversation_states
  add column if not exists marked_unread_at timestamptz;

-- Notifikasi dibisukan sampai waktu ini. NULL / sudah lewat = tidak dibisukan.
-- "Selalu" disimpan sebagai 9999-12-31.
alter table chat_conversation_states
  add column if not exists muted_until timestamptz;
