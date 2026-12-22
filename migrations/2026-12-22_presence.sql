-- BATCH 4a — Presence: kolom last_seen di tabel users (SHARED dengan Solit POS).
-- ADDITIVE: tambah kolom nullable, aman untuk POS (nggak bakal ganggu insert/update
-- existing). JANGAN rename / drop / ubah tipe kolom lama.
--
-- Rules presence di app:
--   now() - last_seen <= 60 detik  → ONLINE
--   selain itu                      → OFFLINE (pakai last_seen buat "terakhir dilihat")

ALTER TABLE users ADD COLUMN IF NOT EXISTS last_seen timestamptz;

COMMENT ON COLUMN users.last_seen IS
  'Heartbeat presence Solit Chat — di-update tiap ~30 detik oleh user online. '
  'Cara baca: (now() - last_seen) <= 60s = online; selain itu = offline (dipakai '
  'buat "terakhir dilihat" di header chat / titik hijau avatar).';
