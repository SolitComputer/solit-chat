"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { renderContent } from "@/components/ai/MessageContent";
import AlyaAvatar, { ALYA_GRADIENT, AlyaIcon } from "@/components/alya/AlyaAvatar";
import AlyaBadge from "@/components/alya/AlyaBadge";
import AlyaQuickActions from "@/components/alya/AlyaQuickActions";
import EmptyState from "@/components/EmptyState";
import { MessageListSkeleton } from "@/components/Skeleton";
import type { AlyaMessage } from "@/lib/alya/types";
import { formatDateSeparator, formatTime } from "@/lib/format";
import { parseMiraOptions } from "@/lib/mira/options";
import { useAutoGrow } from "@/lib/useAutoGrow";
import { isTouchDeviceNow } from "@/lib/useIsTouch";

const PAGE_SIZE = 50;
const LOAD_ERROR = "Riwayat chat belum bisa dimuat. Coba buka lagi sebentar lagi.";
const SEND_ERROR = "Koneksi terputus sebelum jawaban diterima. Tunggu sebentar, lalu buka lagi chat ini.";

async function fetchMessages(before?: string): Promise<AlyaMessage[]> {
  const params = new URLSearchParams({ limit: String(PAGE_SIZE), ...(before ? { before } : {}) });
  const res = await fetch(`/api/alya/messages?${params}`);
  const data = await res.json();
  if (!data.success) throw new Error(data.message);
  return data.messages;
}

function groupByDay(messages: AlyaMessage[]) {
  const groups: { key: string; iso: string; items: AlyaMessage[] }[] = [];
  for (const m of messages) {
    const key = new Date(m.created_at).toDateString();
    const last = groups[groups.length - 1];
    if (last?.key === key) last.items.push(m);
    else groups.push({ key, iso: m.created_at, items: [m] });
  }
  return groups;
}

function bubbleRadius(mine: boolean, consecutive: boolean): string {
  if (mine) return consecutive ? "18px 6px 18px 18px" : "18px 18px 6px 18px";
  return consecutive ? "6px 18px 18px 18px" : "18px 18px 18px 6px";
}

export default function AlyaRoom() {
  const router = useRouter();
  const [messages, setMessages] = useState<AlyaMessage[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingOlder, setLoadingOlder] = useState(false);
  const [hasMore, setHasMore] = useState(false);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  useAutoGrow(textRef, input);
  // Tinggi area sebelum pesan lama ditambahkan, supaya posisi baca tidak loncat.
  const heightBeforeOlder = useRef<number | null>(null);

  const load = useCallback(async () => {
    const list = await fetchMessages();
    setMessages(list);
    setHasMore(list.length === PAGE_SIZE);
  }, []);

  useEffect(() => {
    load()
      .catch(() => setError(LOAD_ERROR))
      .finally(() => setLoading(false));
  }, [load]);

  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (heightBeforeOlder.current !== null) {
      el.scrollTop += el.scrollHeight - heightBeforeOlder.current;
      heightBeforeOlder.current = null;
      return;
    }
    el.scrollTop = el.scrollHeight;
  }, [messages, sending]);

  async function loadOlder() {
    if (loadingOlder || messages.length === 0) return;
    setLoadingOlder(true);
    try {
      const older = await fetchMessages(messages[0].created_at);
      heightBeforeOlder.current = scrollRef.current?.scrollHeight ?? null;
      setMessages((prev) => [...older, ...prev]);
      setHasMore(older.length === PAGE_SIZE);
    } catch {
      setError(LOAD_ERROR);
    } finally {
      setLoadingOlder(false);
    }
  }

  async function send(text: string) {
    const body = text.trim();
    if (!body || sending) return;
    setSending(true);
    setError(null);
    setInput("");
    const optimistic: AlyaMessage = {
      id: `optimistic-${Date.now()}`,
      role: "user",
      content: body,
      metadata: null,
      created_at: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimistic]);
    try {
      const res = await fetch("/api/alya/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      const data = await res.json();
      if (data.success) {
        setMessages((prev) => [...prev.filter((m) => m.id !== optimistic.id), ...data.messages]);
      } else {
        setError(data.message);
      }
    } catch {
      setError(SEND_ERROR);
    } finally {
      setSending(false);
      textRef.current?.focus();
    }
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // HP: Enter = baris baru, kirim lewat tombol. Laptop: Enter = kirim.
    if (e.key === "Enter" && !e.shiftKey && !isTouchDeviceNow()) {
      e.preventDefault();
      send(input);
    }
  }

  const lastId = messages[messages.length - 1]?.id;

  return (
    <div className="flex flex-col h-full bg-[color:var(--surface-app)]">
      <div className="bg-white border-b border-[color:var(--border-default)] px-3 md:px-4 py-2.5 flex items-center gap-3 shrink-0 min-h-[60px]">
        <button
          type="button"
          onClick={() => router.push("/")}
          className="md:hidden w-9 h-9 rounded-full hover:bg-slate-100 text-slate-500 hover:text-slate-900 flex items-center justify-center -ml-1"
          aria-label="Kembali"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
        </button>
        <AlyaAvatar size={40} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center gap-2">
            <div className="text-[15px] font-semibold text-slate-900 truncate">Alya</div>
            <AlyaBadge />
          </div>
          <div className="text-[12px] text-slate-500 truncate">Asisten Akuntansi · hanya baca</div>
        </div>
      </div>

      <div ref={scrollRef} className="flex-1 overflow-y-auto chat-wallpaper px-3 md:px-6 py-3">
        {loading ? (
          <MessageListSkeleton rows={6} />
        ) : messages.length === 0 && !error ? (
          <div className="h-full flex items-center justify-center">
            <EmptyState
              icon={<AlyaIcon size={26} />}
              title="Halo! Saya Alya."
              subtitle="Tanya saya soal laba rugi, neraca, saldo akun, isi jurnal, atau minta cek kesalahan jurnal. Saya hanya membaca, tidak mengubah data."
              action={<AlyaQuickActions onPick={send} />}
              size="sm"
            />
          </div>
        ) : (
          <>
            {hasMore && (
              <div className="flex justify-center py-2">
                <button
                  type="button"
                  onClick={loadOlder}
                  disabled={loadingOlder}
                  className="text-[12.5px] font-medium text-indigo-700 dark:text-indigo-300 bg-white ring-1 ring-[color:var(--border-default)] rounded-full px-3 py-1 hover:bg-slate-50 disabled:opacity-50 transition"
                >
                  {loadingOlder ? "Memuat…" : "Muat pesan lebih lama"}
                </button>
              </div>
            )}
            {groupByDay(messages).map((g) => (
              <div key={g.key}>
                <div className="flex justify-center my-3">
                  <span className="bg-white ring-1 ring-[color:var(--border-default)] text-slate-600 text-[11px] font-medium px-3 py-1 rounded-full">
                    {formatDateSeparator(g.iso)}
                  </span>
                </div>
                {g.items.map((m, i) => {
                  const mine = m.role === "user";
                  const consecutive = g.items[i - 1]?.role === m.role;
                  const parsed = mine ? { text: m.content, options: [] } : parseMiraOptions(m.content);
                  return (
                    <div key={m.id} className={`flex ${mine ? "justify-end" : "justify-start"} ${consecutive ? "mt-[2px]" : "mt-2"}`}>
                      {!mine && (
                        <div className="hidden md:block w-7 mr-2 self-end shrink-0">
                          {!consecutive && <AlyaAvatar size={28} />}
                        </div>
                      )}
                      <div
                        className={`min-w-0 px-3 py-2 ${
                          mine
                            ? "max-w-[85%] md:max-w-[70%] bubble-out"
                            : "max-w-[96%] md:max-w-[80%] bubble-in ring-1 ring-[color:var(--bubble-in-ring)]"
                        }`}
                        style={{ borderRadius: bubbleRadius(mine, consecutive) }}
                      >
                        <div className="text-[14.5px] leading-[1.45] whitespace-pre-wrap break-words">
                          {mine ? m.content : renderContent(parsed.text)}
                        </div>
                        {m.id === lastId && !sending && parsed.options.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {parsed.options.map((opt) => (
                              <button
                                key={opt.value}
                                type="button"
                                onClick={() => send(opt.value)}
                                className="rounded-full border border-indigo-500 bg-white px-3 py-1 text-[13px] font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-900/40 active:scale-95 transition"
                              >
                                {opt.label}
                              </button>
                            ))}
                          </div>
                        )}
                        <div className={`text-[10.5px] mt-1 text-right ${mine ? "text-white/80" : "text-slate-500"}`}>
                          {formatTime(m.created_at)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </>
        )}
        {sending && (
          <div className="flex justify-start mt-2" role="status" aria-label="Alya sedang mengambil data">
            <div className="bubble-in ring-1 ring-[color:var(--bubble-in-ring)] px-3 py-2.5 rounded-[18px_18px_18px_6px] flex gap-1 items-center">
              <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-pulse" />
              <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-pulse [animation-delay:150ms]" />
              <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-pulse [animation-delay:300ms]" />
            </div>
          </div>
        )}
        {error && (
          <div role="alert" className="mt-3 mx-auto max-w-md rounded-xl bg-red-50 text-red-700 dark:text-red-300 text-[13px] px-3 py-2 text-center">
            {error}
          </div>
        )}
      </div>

      <div className="bg-white border-t border-[color:var(--border-default)] px-3 md:px-4 py-2.5 shrink-0">
        <div className="flex items-end gap-2">
          <div className="flex-1 bg-[color:var(--surface-sunken)] rounded-[22px] focus-within:bg-white focus-within:ring-2 focus-within:ring-indigo-300 transition-colors">
            <textarea
              ref={textRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder="Tanya Alya soal akuntansi..."
              aria-label="Pesan untuk Alya"
              rows={1}
              maxLength={2000}
              className="w-full bg-transparent outline-none resize-none px-4 py-2.5 text-[14.5px] max-h-32 text-slate-900"
              style={{ scrollbarWidth: "thin" }}
              disabled={sending}
            />
          </div>
          <button
            type="button"
            onClick={() => send(input)}
            disabled={!input.trim() || sending}
            className="w-11 h-11 rounded-full text-white shadow-sm flex items-center justify-center transition disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 hover:brightness-110"
            style={{ background: ALYA_GRADIENT }}
            title="Kirim"
            aria-label="Kirim"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <path d="M2 21l21-9L2 3v7l15 2-15 2v7z" />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
