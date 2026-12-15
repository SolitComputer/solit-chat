import { createClient } from "@supabase/supabase-js";

// Service-role client — HANYA dipakai di server (API route). Bypass RLS.
// Jangan pernah di-import dari komponen client.
export const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { autoRefreshToken: false, persistSession: false } }
);
