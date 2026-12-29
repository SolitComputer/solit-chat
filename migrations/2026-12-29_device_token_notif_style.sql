-- 2026-12-29 — Notifikasi Android gaya WhatsApp
-- ADDITIVE saja (aman buat Solit POS): tambah 1 kolom nullable di device_tokens.
--   NULL        = token dari APK lama → tetap dikirimi push "notification" FCM seperti sebelumnya.
--   'native_v1' = token dari APK baru → push chat dikirim data-only & dirakit sendiri oleh APK
--                 (1 notif per chat, Balas, Tandai sudah dibaca).
-- Jalankan MANUAL di Supabase SQL editor SEBELUM deploy web.

ALTER TABLE public.device_tokens
  ADD COLUMN IF NOT EXISTS notif_style text;
