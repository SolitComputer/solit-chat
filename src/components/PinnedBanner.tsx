"use client";
import { useState } from "react";
import type { BubbleMsg } from "@/lib/chatTypes";
import { attachFallbackLabel } from "@/lib/shareAttach";

type Props = {
  pinned: BubbleMsg[];
  onJump: (id: string) => void;
  onUnpin: (id: string) => void;
  // BARU: supplier nama sender buat banner (ala WA Web).
  // DmRoom → map dari {me, other}. GroupRoom → map dari members list.
  // Return null/undefined kalau nggak ketemu → banner fallback ke preview only.
  getSenderName?: (senderId: string) => string | null | undefined;
  // BARU: id user yang lagi login → kalau sender_id === myId, label jadi "Anda".
  myId?: string | null;
};

function previewOf(m: BubbleMsg): string {
  if (m.is_deleted) return "Pesan dihapus";
  const t = (m.content ?? "").trim();
  if (t) return t;
  if (m.poll_id) return "📊 Polling";
  if (m.attachment_type === "image") return "📷 Foto";
  if (m.attachment_type === "video") return "🎬 Video";
  if (m.attachment_type === "gif") return "🖼️ GIF";
  // Voice note WA-style: audio + attachment_duration → beda icon dari audio biasa.
  if (m.attachment_type === "audio" && typeof m.attachment_duration === "number") {
    return "🎙️ Pesan Suara";
  }
  if (m.attachment_type === "audio") return "🎵 Audio";
  if (m.attachment_type) return attachFallbackLabel(m.attachment_type, m.attachment_name);
  return "";
}

export default function PinnedBanner({
  pinned,
  onJump,
  onUnpin,
  getSenderName,
  myId,
}: Props) {
  // Multi-pin cycle: tap banner = scroll ke pin aktif + lanjut ke pin berikut
  // (ala WA mobile "1 of 3 pinned"). Index auto-clamp via Math.min di bawah
  // kalau pinned array mengecil (ada yang di-unpin).
  const [activeIdx, setActiveIdx] = useState(0);
  if (pinned.length === 0) return null;
  const idx = Math.min(activeIdx, pinned.length - 1);
  const head = pinned[idx];

  // Label sender: "Anda:" untuk pesan sendiri, nama dari getSenderName untuk pesan orang.
  // Kalau getSenderName null → banner fallback ke preview only (backward-compat).
  const isMine = !!myId && head.sender_id === myId;
  const senderName = isMine ? "Anda" : (getSenderName?.(head.sender_id) ?? "");

  function handleClick() {
    onJump(head.id);
    // Cycle ke pin berikut → banner jadi "tour" semua pin; tap lagi = next pin.
    if (pinned.length > 1) {
      setActiveIdx((i) => (i + 1) % pinned.length);
    }
  }

  return (
    <div className="group relative bg-slate-50 dark:bg-slate-800/60 border-b border-[color:var(--border-default)]">
      <button
        type="button"
        onClick={handleClick}
        className="w-full text-left flex items-stretch gap-2.5 pl-3 pr-9 py-2 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
      >
        {/* Accent bar kiri (ala quoted block WA Web) + icon pin kecil */}
        <div className="shrink-0 flex items-center gap-2">
          <span className="w-[3px] self-stretch bg-[color:var(--brand-600)] rounded-full" />
          <svg
            width="13"
            height="13"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="text-slate-500 dark:text-slate-400"
          >
            <line x1="12" y1="17" x2="12" y2="22" />
            <path d="M5 17h14v-1.76a2 2 0 00-1.11-1.79L15 12V7a1 1 0 011-1 2 2 0 00-2-2h-4a2 2 0 00-2 2 1 1 0 011 1v5l-2.89 1.45A2 2 0 005 15.24V17z" />
          </svg>
        </div>

        {/* Content: counter multi-pin (opsional) + nama sender bold + preview inline */}
        <div className="flex-1 min-w-0 flex flex-col justify-center overflow-hidden">
          {pinned.length > 1 && (
            <div className="text-[10.5px] text-[color:var(--brand-700)] dark:text-[color:var(--brand-400)] font-semibold leading-tight mb-0.5">
              Pin #{idx + 1} dari {pinned.length}
            </div>
          )}
          <div className="text-[13.5px] leading-snug truncate text-slate-700 dark:text-slate-300">
            {senderName && (
              <span className="font-semibold text-slate-900 dark:text-slate-100">
                {senderName}:
              </span>
            )}
            <span className={senderName ? "ml-1" : ""}>{previewOf(head)}</span>
          </div>
        </div>
      </button>

      {/* Unpin button — hidden by default, muncul saat hover (desktop).
          Mobile: user tetap bisa unpin via long-press pesan asli → menu "Lepas Pin". */}
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onUnpin(head.id);
        }}
        className="absolute right-2 top-1/2 -translate-y-1/2 opacity-0 group-hover:opacity-100 transition-opacity w-6 h-6 rounded-full hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-400 hover:text-red-500 flex items-center justify-center"
        title="Lepas pin"
        aria-label="Lepas pin"
      >
        <svg
          width="12"
          height="12"
          viewBox="0 0 24 24"
          fill="none"
          stroke="currentColor"
          strokeWidth="2.5"
          strokeLinecap="round"
          strokeLinejoin="round"
        >
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>
    </div>
  );
}