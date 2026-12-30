"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { MessageListSkeleton } from "@/components/Skeleton";
import EmptyState from "@/components/EmptyState";
import { formatTime, formatDateSeparator } from "@/lib/format";
import { useAutoGrow } from "@/lib/useAutoGrow";
import { isTouchDeviceNow } from "@/lib/useIsTouch";

type MelodyMsg = {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  provider: string | null;
  tool_names: string[] | null;
  created_at: string;
};

function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

// Render konten pesan Melody — minimal markdown: **bold**, baris baru, `code`.
function renderContent(content: string): React.ReactNode[] {
  const lines = content.split("\n");
  return lines.map((line, idx) => {
    const parts: React.ReactNode[] = [];
    let remaining = line;
    let key = 0;
    const regex = /(\*\*[^*]+\*\*|`[^`]+`)/g;
    let match: RegExpExecArray | null;
    let lastEnd = 0;
    while ((match = regex.exec(remaining)) !== null) {
      if (match.index > lastEnd) parts.push(remaining.slice(lastEnd, match.index));
      const tok = match[0];
      if (tok.startsWith("**")) {
        parts.push(<strong key={`b-${idx}-${key++}`}>{tok.slice(2, -2)}</strong>);
      } else {
        parts.push(
          <code key={`c-${idx}-${key++}`} className="px-1.5 py-0.5 rounded bg-black/10 text-[12.5px] font-mono">
            {tok.slice(1, -1)}
          </code>
        );
      }
      lastEnd = match.index + tok.length;
    }
    if (lastEnd < remaining.length) parts.push(remaining.slice(lastEnd));
    return (
      <span key={idx}>
        {parts.length ? parts : line}
        {idx < lines.length - 1 && <br />}
      </span>
    );
  });
}

function MelodyBadge() {
  return (
    <span className="inline-flex items-center gap-1 ml-2 px-1.5 py-0.5 rounded bg-fuchsia-50 text-[10px] font-semibold text-fuchsia-700 uppercase tracking-wide">
      AI
    </span>
  );
}

function MelodyAvatar({ size = 36 }: { size?: number }) {
  // Palette beda dari Mira (teal) — Melody pakai gradient fuchsia/pink untuk
  // bedain visual secara cepat di sidebar & header.
  return (
    <span
      className="inline-flex items-center justify-center shrink-0 rounded-full text-white shadow-sm"
      style={{
        width: size,
        height: size,
        background: "linear-gradient(135deg, #a855f7 0%, #ec4899 100%)",
      }}
      aria-label="Melody"
    >
      <svg
        width={size * 0.58}
        height={size * 0.58}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        <path d="M9 18V5l12-2v13" />
        <circle cx="6" cy="18" r="3" />
        <circle cx="18" cy="16" r="3" />
      </svg>
    </span>
  );
}

export default function MelodyRoom() {
  const router = useRouter();
  const [messages, setMessages] = useState<MelodyMsg[]>([]);
  const [loading, setLoading] = useState(true);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  useAutoGrow(textRef, input);
  const firstScrollRef = useRef(true);

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/melody/messages");
      const d = await r.json();
      if (d.success) setMessages(d.messages);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (messages.length === 0) return;
    bottomRef.current?.scrollIntoView({ behavior: firstScrollRef.current ? "auto" : "smooth" });
    firstScrollRef.current = false;
  }, [messages.length]);

  async function send() {
    const body = input.trim();
    if (!body || sending) return;
    setSending(true);
    setInput("");
    const now = new Date().toISOString();
    setMessages((prev) => [
      ...prev,
      {
        id: `optimistic-${Date.now()}`,
        role: "user",
        content: body,
        provider: null,
        tool_names: null,
        created_at: now,
      },
    ]);
    try {
      await fetch("/api/melody/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ body }),
      });
      await load();
    } catch {
      await load();
    } finally {
      setSending(false);
      textRef.current?.focus();
    }
  }

  function onKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // HP: Enter = baris baru, kirim lewat tombol. Laptop: Enter = kirim.
    if (e.key === "Enter" && !e.shiftKey && !isTouchDeviceNow()) {
      e.preventDefault();
      send();
    }
  }

  const grouped: { key: string; iso: string; items: MelodyMsg[] }[] = [];
  for (const m of messages) {
    const k = dayKey(m.created_at);
    const last = grouped[grouped.length - 1];
    if (!last || last.key !== k) grouped.push({ key: k, iso: m.created_at, items: [m] });
    else last.items.push(m);
  }

  return (
    <div className="flex flex-col h-full bg-[color:var(--surface-app)]">
      {/* Header */}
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
        <MelodyAvatar size={40} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center">
            <div className="text-[15px] font-semibold text-slate-900 truncate">Melody</div>
            <MelodyBadge />
          </div>
          <div className="text-[12px] text-slate-500 truncate">
            AI CEO · analisa stok, penjualan & operasional
          </div>
        </div>
      </div>

      {/* Chat area */}
      <div className="flex-1 overflow-y-auto chat-wallpaper px-3 md:px-6 py-3">
        {loading ? (
          <MessageListSkeleton rows={6} />
        ) : messages.length === 0 ? (
          <div className="h-full flex items-center justify-center">
            <EmptyState
              icon={
                <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M9 18V5l12-2v13" />
                  <circle cx="6" cy="18" r="3" />
                  <circle cx="18" cy="16" r="3" />
                </svg>
              }
              title="Halo! Saya Melody."
              subtitle={
                "AI CEO Solit 03 — tanya saya soal stok laptop ready, aksesori, transaksi terbaru, absensi/lembur Anda, " +
                "atau tren penjualan. Semua jawaban saya pakai data asli dari sistem, bukan karangan."
              }
              size="sm"
            />
          </div>
        ) : (
          <>
            {grouped.map((g) => (
              <div key={g.key}>
                <div className="flex justify-center my-3">
                  <span className="bg-white ring-1 ring-[color:var(--border-default)] text-slate-600 text-[11px] font-medium px-3 py-1 rounded-full">
                    {formatDateSeparator(g.iso)}
                  </span>
                </div>
                {g.items.map((m, i) => {
                  const mine = m.role === "user";
                  const prev = g.items[i - 1];
                  const consecutive = prev && prev.role === m.role;
                  return (
                    <div
                      key={m.id}
                      className={`flex ${mine ? "justify-end" : "justify-start"} ${consecutive ? "mt-[2px]" : "mt-2"}`}
                    >
                      {!mine && !consecutive && (
                        <div className="mr-2 self-end">
                          <MelodyAvatar size={28} />
                        </div>
                      )}
                      {!mine && consecutive && <div className="w-[36px] shrink-0" aria-hidden />}
                      <div
                        className={`max-w-[85%] md:max-w-[70%] px-3 py-2 ${
                          mine ? "bubble-out" : "bubble-in ring-1 ring-[color:var(--bubble-in-ring)]"
                        }`}
                        style={{
                          borderRadius: mine
                            ? consecutive
                              ? "18px 6px 18px 18px"
                              : "18px 18px 6px 18px"
                            : consecutive
                            ? "6px 18px 18px 18px"
                            : "18px 18px 18px 6px",
                        }}
                      >
                        <div className="text-[14.5px] leading-[1.45] whitespace-pre-wrap break-words">
                          {renderContent(m.content)}
                        </div>
                        <div
                          className={`text-[10.5px] mt-1 text-right ${mine ? "text-white/80" : "text-slate-500"}`}
                        >
                          {formatTime(m.created_at)}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
            <div ref={bottomRef} />
          </>
        )}
        {sending && (
          <div className="flex justify-start mt-2">
            <div className="mr-2 self-end">
              <MelodyAvatar size={28} />
            </div>
            <div className="bubble-in ring-1 ring-[color:var(--bubble-in-ring)] px-3 py-2 rounded-[18px_18px_18px_6px]">
              <div className="flex gap-1 items-center">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-pulse" />
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-pulse [animation-delay:150ms]" />
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-pulse [animation-delay:300ms]" />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Composer */}
      <div className="bg-white border-t border-[color:var(--border-default)] px-3 md:px-4 py-2.5 shrink-0">
        <div className="flex items-end gap-2">
          <div className="flex-1 bg-[color:var(--surface-sunken)] rounded-[22px] focus-within:bg-white focus-within:ring-2 focus-within:ring-pink-300 transition-colors">
            <textarea
              ref={textRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKey}
              placeholder="Tanya Melody soal stok, penjualan, atau absensi Anda..."
              rows={1}
              className="w-full bg-transparent outline-none resize-none px-4 py-2.5 text-[14.5px] max-h-32"
              style={{ scrollbarWidth: "thin" }}
              disabled={sending}
            />
          </div>
          <button
            type="button"
            onClick={send}
            disabled={!input.trim() || sending}
            className="w-11 h-11 rounded-full text-white shadow-sm flex items-center justify-center transition disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 hover:brightness-110"
            style={{ background: "linear-gradient(135deg, #a855f7 0%, #ec4899 100%)" }}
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
