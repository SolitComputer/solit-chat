-- Migration: tabel pesan Melody (AI CEO) — mirror pola ai_cfo_messages punya Mira.
-- Aman dijalankan berulang (IF NOT EXISTS). ADDITIVE ONLY.
-- JALANKAN MANUAL di Supabase SQL Editor (bukan dari app).
--
-- Dampak ke POS: NIHIL. Tabel baru, tidak mengganggu ai_ceo_* (tabel POS) atau
-- ai_cfo_* (tabel Mira). Melody simpan percakapan di sini terpisah supaya
-- lifecycle chat gak bentrok dengan reminder/escalation flow POS.

create table if not exists melody_messages (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null,
  role text not null check (role in ('user', 'assistant', 'system')),
  content text not null,
  provider text,            -- "deepseek" | "gemini" | "groq" | null (user msg)
  tool_names text[],        -- daftar tool yang dipanggil assistant di turn ini
  usage jsonb,              -- { prompt_tokens, completion_tokens, total_tokens } kalau tersedia
  metadata jsonb,           -- cadangan untuk field ekstra (mirror Mira)
  created_at timestamptz not null default now()
);

create index if not exists idx_melody_messages_user_created
  on melody_messages (user_id, created_at);

-- Catatan: ai_ceo_provider_health REUSE dari skema POS (udah ada) — Melody
-- share state fallback provider yang sama dengan POS supaya quota/budget
-- Gemini & saldo DeepSeek nggak dihitung dua kali.
