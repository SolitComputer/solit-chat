# CLAUDE.md — Solit Chat

Panduan untuk Claude Code saat kerja di repo ini. **Selalu baca & patuhi file ini.**

## Tentang Project

**Solit Chat** = aplikasi chat/messenger internal karyawan Solit 03 (gaya WhatsApp), live di **chat.solit.id**. Diekstrak dari fitur chat yang dulu ada di dalam Solit POS, jadi app sendiri yang **berbagi SATU database** dengan Solit POS (Supabase self-hosted di `supabase.solit.id`).

Karena DB-nya dipakai bareng POS, **setiap perubahan DB wajib aman buat POS**.

## Tech Stack

- Next.js **15.1.6** (App Router) + React 19
- TypeScript **strict**
- Tailwind CSS
- Supabase self-hosted (Postgres 17), via `@supabase/supabase-js`
- Auth: JWT sendiri (library `jose`, HS256) + `bcryptjs` — **BUKAN Supabase Auth**
- Deploy: PM2 + Cloudflare Tunnel

## ATURAN PENTING (wajib)

1. **Akses DB lewat API route + `supabaseAdmin` (service_role)**, bukan dari client. Client hanya panggil API route sendiri (`/api/...`).
2. **Auth lewat `withAuth`** (dari `src/lib/auth.ts`). Token ada di cookie bernama `token`, ditandatangani pakai `JWT_SECRET` yang SAMA dengan Solit POS (biar SSO nyambung).
3. **Realtime pakai client-side broadcast**, BUKAN HTTP broadcast server (endpoint broadcast server nggak reliable di self-hosted). Pola: setelah API sukses, sisi pengirim `channel.send({ type:"broadcast", event:"new", payload:{...} })` → sisi lain nangkep event → **refetch** via API. Helper channel ada di `src/lib/topics.ts` (`dmTopic`, `groupTopic`, `userTopic`) & `src/lib/realtime.ts`.
4. **JANGAN mecah chat di Solit POS.** POS masih baca tabel `messages` & `group_messages`. Perubahan DB harus **additive** (`CREATE TABLE` baru / `ALTER TABLE ... ADD COLUMN` nullable). JANGAN rename/drop/ubah tipe kolom yang ada.
5. **JANGAN pernah sentuh `chat_conversations` & `chat_messages`** — itu sistem **Leads Chat customer** (WA/FB/IG via Fonnte), terpisah total dari chat internal.
6. **JANGAN auto-run migrasi DB.** Tulis SQL-nya ke folder `migrations/` lalu tampilkan ke user biar dijalanin manual di Supabase.
7. Bahasa UI: **Indonesia**. Pastikan `npm run dev` bebas error (TypeScript strict).

## Struktur Folder (jaga tetap konsisten)

    src/
      app/
        api/            # route handlers (pakai withAuth + supabaseAdmin)
          auth/login, auth/logout, me, users, dm,
          conversations, groups, groups/[id], groups/[id]/messages
        login/          # halaman login
        ...             # halaman chat
      components/        # GroupRoom, DmRoom, Sidebar, Avatar,
                         # NewChatModal, NewGroupModal, Ticks
      lib/
        auth.ts          # signToken / verifyToken / withAuth
        supabaseAdmin.ts # client service_role (server-only)
        supabaseClient.ts# client anon (browser, buat channel realtime)
        topics.ts        # dmTopic / groupTopic / userTopic
        realtime.ts      # helper broadcast + subscribe
        avatar.ts, format.ts, storage.ts
      middleware.ts      # proteksi route via cookie token

## Database (skema yang dipakai — SUDAH ADA, reuse)

**DM — tabel `messages`** (RLS OFF):
`id, sender_id, receiver_id, content, is_read, is_deleted, edited_at, created_at, attachment_url, attachment_type, attachment_name, attachment_size`
(catatan: belum ada `reply_to_id`)

**`chat_groups`** (RLS OFF):
`id, name, description, avatar_url, created_by, created_at, updated_at, is_default`

**`chat_group_members`** (RLS OFF):
`group_id, user_id, role('owner'|'member'), added_by, joined_at`

**`group_messages`** (RLS ON, policy `USING(true)`):
`id, group_id, sender_id, sender_name (NOT NULL), sender_role (NOT NULL), content, reply_to_id, is_deleted, edited_at, created_at, attachment_*`

**`group_message_reads`** (RLS OFF): `message_id, user_id, group_id, read_at`
**`chat_group_last_read`** (RLS OFF): `user_id, group_id, last_read_at`

**`users`** (dipakai bareng POS): `id, name, role, roles (text[]), phone_number, email, password, password_set, is_active, deleted_at, shift`

Pola insert pesan grup (wajib isi `sender_name` & `sender_role`):

    group_messages.insert({ group_id, sender_id, sender_name: user.name, sender_role: user.role, content, reply_to_id })

**JANGAN SENTUH:** `chat_conversations`, `chat_messages` (Leads Chat customer).

## Auth

- Login pakai **nomor HP + password** (kredensial sama dengan Solit POS). Cek password pakai `bcryptjs` terhadap kolom `users.password`.
- Token JWT (jose, HS256, `JWT_SECRET`) disimpan di cookie `token`. Cookie domain `.solit.id` biar bisa SSO lintas subdomain.
- Semua API route dibungkus `withAuth`; jangan expose service_role ke client.

## Realtime

- Client subscribe ke channel per-percakapan (`dmTopic(a,b)` / `groupTopic(groupId)`).
- Tiap aksi (kirim / hapus / edit / pin / vote) → API sukses → broadcast sinyal → sisi lain **refetch** data via API (jangan kirim isi pesan lewat payload sebagai sumber kebenaran).
- Jangan pakai `/realtime/v1/api/broadcast` (HTTP) — nggak jalan di server ini.

## Deployment (server, bukan laptop)

- Server path: `/www/wwwroot/chat.solit.id`
- Jalan di **port 3005** via PM2 nama **`solit-chat`** (`package.json` → `"start": "next start -p 3005"`)
- Deploy: `git pull` → `npm install` → `npm run build` → `pm2 restart solit-chat`
- Public lewat **Cloudflare Tunnel** ke `http://localhost:3005` (domain `chat.solit.id`)

## Environment Variables (.env.local)

    NEXT_PUBLIC_SUPABASE_URL=https://supabase.solit.id
    NEXT_PUBLIC_SUPABASE_ANON_KEY=...
    SUPABASE_SERVICE_ROLE_KEY=...        # server-only, jangan bocor ke client
    JWT_SECRET=...                       # HARUS sama dengan Solit POS
    COOKIE_DOMAIN=.solit.id
    GIPHY_API_KEY=...                    # buat fitur GIF (server-only)

`.env.local` JANGAN di-commit (sudah di `.gitignore`). Tiap env baru, tambahin juga ke `.env.local.example` (nilainya dikosongin).

## Konvensi Coding

- Production-ready, modular, reusable component. Hindari overengineering.
- Selalu `async/await`, pola TypeScript strict-safe.
- App Router: pisahkan Server vs Client Component dengan benar (`"use client"` cuma kalau perlu), hindari hydration mismatch, pakai loading/error state yang proper.
- **Jangan hapus fungsi yang sudah ada** kecuali diminta. Jaga struktur folder & konsistensi desain UI.
- Optimalkan buat keterbacaan & maintainability.

## Gaya Komunikasi ke User

- User namanya **Moreno** — selalu sapa dia dengan nama itu.
- Semua komunikasi pakai **Bahasa Indonesia**.
- Kalau kasih instruksi edit kode: **sebutkan ada di baris (line) berapa**, tunjukkan **before / after**, dan pakai format **"cari ini, ganti dengan ini"** (find/replace) — bukan cuma diff `+/-`.
- Saat debugging: (1) cari root cause, (2) jelasin kenapa errornya, (3) kasih fix pasti, (4) tampilkan kode yang udah dibenerin, (5) sebutkan file yang kena.