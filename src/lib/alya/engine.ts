import type Anthropic from "@anthropic-ai/sdk";
import { wrapUntrustedText } from "@/lib/ai/untrusted";
import { AlyaDataError, safeErrorMessage } from "@/lib/alya/errors";
import { findNumberProblem, maskOldNumbers } from "@/lib/alya/numberGuard";
import { buildSystemPrompt } from "@/lib/alya/prompt";
import { ALYA_TOOLS, runTool, ToolInputError } from "@/lib/alya/tools";
import type { AlyaActor, AlyaMessage, ToolOutput } from "@/lib/alya/types";
import { getAnthropic, getMiraModel } from "@/lib/mira/client";

const MAX_TOOL_ROUNDS = 4;
const MAX_TOKENS = 2000;
const NO_FINDING = /\btidak (?:ada|ditemukan|menemukan)\s+(?:\S+\s+){0,2}(?:temuan|kesalahan|masalah)/i;

const AI_DOWN = "Alya sedang tidak bisa memproses pertanyaan. Coba lagi beberapa menit lagi.";
const NO_KEY = "Konfigurasi AI di server belum lengkap. Hubungi admin.";
const NO_ANSWER =
  "Saya belum bisa menjawab itu dari data yang diambil. Coba sebutkan laporan dan bulannya, misalnya \"laba rugi November 2026\".";

export type TurnResult = { reply: string; metadata: Record<string, unknown> };

type Turn = { outputs: ToolOutput[]; errors: Set<string>; tools: string[] };

// Hasil alat memuat teks bebas dari database; kurung sudut dibuang supaya isinya
// tidak bisa menutup pembungkus.
const asUntrusted = (value: unknown) => wrapUntrustedText(JSON.stringify(value).replace(/[<>]/g, " ")) ?? "";

function toHistory(messages: AlyaMessage[]): Anthropic.MessageParam[] {
  const turns = messages.map((m) => ({
    role: m.role,
    content: m.role === "assistant" ? maskOldNumbers(m.content) : m.content,
  }));
  while (turns.length > 0 && turns[0].role !== "user") turns.shift();
  return turns;
}

async function runToolCall(actor: AlyaActor, call: Anthropic.ToolUseBlock, turn: Turn): Promise<Anthropic.ToolResultBlockParam> {
  const result = (content: string, is_error = false) =>
    ({ type: "tool_result", tool_use_id: call.id, content, is_error }) satisfies Anthropic.ToolResultBlockParam;
  turn.tools.push(call.name);
  try {
    const output = await runTool(actor, call.name, (call.input ?? {}) as Record<string, unknown>);
    turn.outputs.push(output);
    return result(asUntrusted(output.data));
  } catch (err) {
    if (err instanceof ToolInputError) return result(asUntrusted(err.message), true);
    if (!(err instanceof AlyaDataError)) {
      console.error("[alya] alat gagal:", call.name, err instanceof Error ? err.name : "unknown");
    }
    const message = safeErrorMessage(err);
    turn.errors.add(message);
    return result(`Data gagal diambil. ${message}`, true);
  }
}

function findProblem(answer: string, turn: Turn): string | null {
  if (turn.outputs.some((o) => o.incomplete) && NO_FINDING.test(answer)) {
    return "Ada pengecekan yang belum selesai, jadi jangan menyebut tidak ada temuan.";
  }
  return findNumberProblem(answer, turn.outputs.map((o) => `${o.block}\n${JSON.stringify(o.data)}`).join("\n"));
}

function compose(answer: string, turn: Turn): string {
  const errors = [...turn.errors].map((e) => `**Data belum bisa diambil.** ${e}`);
  return [...errors, ...turn.outputs.map((o) => o.block), answer].filter(Boolean).join("\n\n");
}

export async function runAlyaTurn(actor: AlyaActor, messages: AlyaMessage[]): Promise<TurnResult> {
  const client = getAnthropic();
  if (!client) return { reply: NO_KEY, metadata: { error: "missing_key" } };

  const turn: Turn = { outputs: [], errors: new Set(), tools: [] };
  const convo = toHistory(messages);
  let guardFailed = false;
  let answer = "";

  try {
    const model = await getMiraModel();
    const system = buildSystemPrompt(actor);
    for (let round = 0; round <= MAX_TOOL_ROUNDS + 1; round++) {
      const res = await client.messages.create({
        model,
        max_tokens: MAX_TOKENS,
        system,
        messages: convo,
        tools: ALYA_TOOLS,
        ...(round >= MAX_TOOL_ROUNDS ? { tool_choice: { type: "none" } as unknown as Anthropic.MessageCreateParams["tool_choice"] } : {}),
      });
      convo.push({ role: "assistant", content: res.content });

      const calls = res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === "tool_use");
      if (calls.length > 0) {
        convo.push({ role: "user", content: await Promise.all(calls.map((c) => runToolCall(actor, c, turn))) });
        // Semua pengambilan gagal: cukup pesan gagalnya, tanpa tulisan AI.
        if (turn.errors.size > 0 && turn.outputs.length === 0) break;
        continue;
      }

      const text = res.content.map((b) => (b.type === "text" ? b.text : "")).join("").trim();
      const problem = findProblem(text, turn);
      if (!problem) {
        answer = text;
        break;
      }
      if (guardFailed) break;
      guardFailed = true;
      convo.push({
        role: "user",
        content: `[Pemeriksa sistem] Jawabanmu belum bisa dikirim: ${problem} Tulis ulang jawabannya tanpa menyebut pemeriksaan ini.`,
      });
    }
  } catch (err) {
    console.error("[alya] AI gagal:", err instanceof Error ? err.name : "unknown");
    if (turn.outputs.length === 0 && turn.errors.size === 0) return { reply: AI_DOWN, metadata: { error: "ai" } };
  }

  return {
    reply: compose(answer, turn) || NO_ANSWER,
    metadata: { tools: turn.tools, guard_retry: guardFailed, explained: answer !== "" },
  };
}
