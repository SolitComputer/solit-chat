-- Migration: additive columns & tables untuk fitur chat baru
-- Aman dijalankan berulang (semua pakai IF NOT EXISTS).
-- JALANKAN MANUAL di Supabase SQL Editor (bukan otomatis dari app).

-- Reply, pin, poll hook di tabel pesan yang sudah ada
alter table messages       add column if not exists reply_to_id uuid;
alter table messages       add column if not exists pinned_at   timestamptz;
alter table group_messages add column if not exists pinned_at   timestamptz;
alter table messages       add column if not exists poll_id     uuid;
alter table group_messages add column if not exists poll_id     uuid;

-- Polling
create table if not exists chat_polls (
  id uuid primary key default gen_random_uuid(),
  question text not null,
  allow_multiple boolean not null default false,
  created_by uuid,
  created_at timestamptz not null default now()
);

create table if not exists chat_poll_options (
  id uuid primary key default gen_random_uuid(),
  poll_id uuid not null references chat_polls(id) on delete cascade,
  text text not null,
  position int not null default 0
);

create table if not exists chat_poll_votes (
  poll_id uuid not null,
  option_id uuid not null references chat_poll_options(id) on delete cascade,
  user_id uuid not null,
  created_at timestamptz not null default now(),
  primary key (option_id, user_id)
);

-- Index pendukung (opsional tapi disarankan)
create index if not exists idx_messages_pinned_at
  on messages (receiver_id, sender_id)
  where pinned_at is not null;

create index if not exists idx_group_messages_pinned_at
  on group_messages (group_id)
  where pinned_at is not null;

create index if not exists idx_chat_poll_options_poll_id
  on chat_poll_options (poll_id, position);

create index if not exists idx_chat_poll_votes_poll_id
  on chat_poll_votes (poll_id);
