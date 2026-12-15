"use client";
import { createClient } from "@supabase/supabase-js";

// Client anon — di browser, HANYA dipakai buat subscribe realtime broadcast.
// Isi pesan tetap lewat API route yang ter-auth, bukan query tabel langsung.
let client: ReturnType<typeof createClient> | null = null;
export function getSupabaseClient() {
  if (!client) {
    client = createClient(
      process.env.NEXT_PUBLIC_SUPABASE_URL!,
      process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
    );
  }
  return client;
}
