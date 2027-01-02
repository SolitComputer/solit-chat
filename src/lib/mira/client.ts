// Koneksi AI untuk Mira & Alya: DeepSeek. Dipakai SERVER-ONLY (API route).
// API key diambil dari env DEEPSEEK_API_KEY (sama dengan Melody). Kalau kosong → return null,
// jangan crash — caller harus balas pesan maintenance.
// Library @anthropic-ai/sdk tetap dipakai karena DeepSeek menerima format API yang sama;
// request-nya ke server DeepSeek, bukan ke Claude.
import Anthropic from "@anthropic-ai/sdk";
import { supabaseAdmin } from "@/lib/supabaseAdmin";

const DEEPSEEK_BASE_URL = "https://api.deepseek.com/anthropic";
const DEFAULT_MODEL = "deepseek-flash"; // yang bisa membaca foto

let cached: Anthropic | null = null;

export function getAnthropic(): Anthropic | null {
  if (cached) return cached;
  const key = process.env.DEEPSEEK_API_KEY;
  if (!key || key.length < 8) return null;
  try {
    const client = new Anthropic({ apiKey: key, baseURL: DEEPSEEK_BASE_URL });
    // DeepSeek menyalakan "thinking" sendiri kalau tidak diatur, dan itu menghabiskan jatah
    // max_tokens yang kecil (jawaban jadi kosong). Jadi dimatikan, kecuali diminta.
    const kirim = client.messages.create.bind(client.messages) as (body: any, opsi?: any) => any;
    (client.messages as any).create = (body: any, opsi?: any) =>
      kirim({ thinking: { type: "disabled" }, ...body }, opsi);
    cached = client;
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

// MIRA_MODEL di tabel ai_cfo_config hanya dipakai kalau isinya model DeepSeek.
export async function getMiraModel(): Promise<string> {
  const cfg = await getMiraConfig();
  const m = cfg.MIRA_MODEL;
  return m?.startsWith("deepseek") ? m : DEFAULT_MODEL;
}