-- Tambah kolom bukti foto (OPSIONAL) ke fund_requests untuk fitur pengajuan + bukti.
-- ADDITIVE ONLY: tidak sentuh kolom lain. Aman untuk Solit POS (POS boleh ignore).
-- POS yang nanti bikin signed URL sendiri dari path ini (bucket: chat-uploads).

ALTER TABLE fund_requests
  ADD COLUMN IF NOT EXISTS bukti_foto_path text;

COMMENT ON COLUMN fund_requests.bukti_foto_path IS
  'Path foto bukti (struk/nota/bukti transfer) di bucket chat-uploads. Opsional, diisi saat pengajuan dibuat lewat Mira yang menyertakan foto bukti.';
