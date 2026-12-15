# Solit Chat (chat.solit.id)

App chat internal Solit 03 — diekstrak dari chat yang sudah ada di Solit POS,
dibikin jadi app sendiri. **Database tetap SATU** dengan Solit POS (self-hosted
Supabase di supabase.solit.id) — app ini cuma nunjuk ke tabel yang sudah ada.

## Yang sudah ada di scaffold ini (Fase 1 — slice DM)
- Auth SSO: baca cookie `token` (JWT) yang sama dengan POS (`JWT_SECRET` sama).
- API route pakai `supabaseAdmin` (service_role) — pola sama dengan POS.
- Realtime pakai **broadcast sinyal** (bukan isi pesan) → isi selalu lewat API
  ter-auth. Ini yang nutup lubang anon nanti di Fase 3.
- DM 1-lawan-1 end-to-end (tabel `messages`): daftar user, kirim, terima realtime.

## Setup
1. `npm install`
2. Copy `.env.local.example` jadi `.env.local`, isi SEMUA nilainya SAMA PERSIS
   dengan `.env` Solit POS (URL, anon key, service role key, JWT_SECRET).
3. `npm run dev` → buka http://localhost:3000

> Catatan dev lokal: di localhost cookie `token` dari pos.solit.id belum kebawa.
> Buat tes lokal, login dulu di POS lalu copy cookie `token`-nya, atau tunggu
> SSO cookie domain `.solit.id` aktif (lihat bawah) dan tes langsung di
> chat.solit.id setelah deploy.

## SSO (biar sekali login kebawa)
Cookie `token` POS sekarang host-only (pos.solit.id). Supaya kebaca di
chat.solit.id, set domainnya ke `.solit.id` di POS:
- Tambah env POS: `COOKIE_DOMAIN=.solit.id`
- Update tempat SET + CLEAR cookie `token` di POS (login, logout, middleware)
  biar pakai domain itu. (Lihat chat dgn Claude — ada find/replace-nya.)

## Deploy (sama pola POS)
- Proses PM2 sendiri, misal `solit-chat`, source di server.
- `NEXT_PUBLIC_*` di-bake saat build → tiap ganti env WAJIB `npm run build` ulang.
- Subdomain chat.solit.id via Cloudflare Tunnel (CNAME ke cfargotunnel).

## Berikutnya
- Grup chat (chat_groups / chat_group_members / group_messages).
- Lampiran (foto/file) via Supabase Storage.
- Centang baca (group_message_reads / messages.is_read).
- Fase 3: kunci tabel (RLS deny-all anon) setelah POS pindah pola broadcast.
- Fase 4: PWA + Capacitor APK.
