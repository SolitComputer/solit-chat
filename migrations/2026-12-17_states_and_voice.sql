-- Migration: arsip/pin percakapan per-user + durasi voice note
-- Aman dijalankan berulang (semua IF NOT EXISTS).
-- JALANKAN MANUAL di Supabase SQL Editor (bukan dari app).

-- State percakapan per-user (pin & arsip di sidebar)
create table if not exists chat_conversation_states (
  user_id uuid not null,
  peer_type text not null check (peer_type in ('dm','group')),
  peer_id uuid not null,
  pinned_at timestamptz,
  archived_at timestamptz,
  primary key (user_id, peer_type, peer_id)
);

create index if not exists idx_chat_conv_states_user
  on chat_conversation_states (user_id);

-- Durasi voice note (detik). Nullable — kolom tambahan aman buat POS.
alter table messages       add column if not exists attachment_duration int;
alter table group_messages add column if not exists attachment_duration int;
