// Anthropic client untuk Mira. Dipakai SERVER-ONLY (API route).
// API key diambil dari env ANTHROPIC_API_KEY. Kalau kosong → return null,
// jangan crash — caller harus balas pesan maintenance.
import Anthropic from "@anthropic-ai/sdk";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

const DEFAULT_MODEL = "claude-sonnet-5-5";

let cached: Anthropic | null = null;

export function getAnthropic(): Anthropic | null {
  if (cached) return cached;
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key || key.length < 8) return null;
  try {
    cached = new Anthropic({ apiKey: key });
    return cached;
  } catch {
    return null;
  }
}

export async function getMiraConfig(): Promise<Record<string, string>> {
  try {
    const { data } = await supabaseAdmin
      .from("ai_cfo_config")
      .select("key,value");
    const out: Record<string, string> = {};
    for (const row of (data ?? []) as any[]) {
      if (typeof row.key === "string") out[row.key] = String(row.value ?? "");
    }
    return out;
  } catch {
    return {};
  }
}

export async function getMiraModel(): Promise<string> {
  const cfg = await getMiraConfig();
  const m = cfg.MIRA_MODEL;
  return m && m.length > 0 ? m : DEFAULT_MODEL;
}
