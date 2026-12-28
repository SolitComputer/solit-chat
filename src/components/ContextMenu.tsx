"use client";
import { useEffect, useRef } from "react";

export type MenuAction =
  | "reply"
  | "copy"
  | "forward"
  | "pin"
  | "unpin"
  | "edit"
  | "select"
  | "delete"
  | "info"
  | "archive"
  | "unarchive"
  | "mark_unread"
  | "mark_read"
  | "mute"
  | "unmute"
  | "star"
  | "unstar";

export type MenuItem = {
  key: MenuAction;
  label: string;
  danger?: boolean;
  icon?: React.ReactNode;
};

type Props = {
  x: number;
  y: number;
  items: MenuItem[];
  onPick: (k: MenuAction) => void;
  onClose: () => void;
  // NEW: Reaction emoji row ala WA Web — kalau onReact ga di-pass, row-nya ga muncul
  onReact?: (emoji: string) => void;
  onOpenMoreEmoji?: () => void;
};

// Reaction emoji default (ala WA Web desktop)
const QUICK_EMOJIS = ["👍", "❤️", "😂", "😮", "😢", "🙏"];

// Default icon per MenuAction — dipake kalau MenuItem.icon ga di-set manual
const DEFAULT_ICONS: Record<MenuAction, React.ReactNode> = {
  reply: <IconReply />,
  copy: <IconCopy />,
  forward: <IconForward />,
  pin: <IconPin />,
  unpin: <IconUnpin />,
  edit: <IconEdit />,
  select: <IconSelect />,
  delete: <IconDelete />,
  info: <IconInfo />,
  archive: <IconArchive />,
  unarchive: <IconUnarchive />,
  mark_unread: <IconMarkUnread />,
  mark_read: <IconMarkRead />,
  mute: <IconBellOff />,
  unmute: <IconBell />,
  star: <IconStar />,
  unstar: <IconStarOff />,
};

export default function ContextMenu({
  x,
  y,
  items,
  onPick,
  onClose,
  onReact,
  onOpenMoreEmoji,
}: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  // Clamp posisi — kalau ada reaction row, tinggi estimasi ditambah
  const showReactionRow = !!onReact;
  const estH = (showReactionRow ? 56 : 0) + items.length * 40 + 16;
  const vw = typeof window !== "undefined" ? window.innerWidth : 1024;
  const vh = typeof window !== "undefined" ? window.innerHeight : 768;
  const left = Math.min(x, vw - 240);
  const top = Math.min(y, vh - estH - 10);

  function reactWith(emoji: string) {
    onReact?.(emoji);
    onClose();
  }

  return (
    <>
      <div
        className="fixed inset-0 z-40"
        onClick={onClose}
        onContextMenu={(e) => {
          e.preventDefault();
          onClose();
        }}
      />
      <div
        ref={ref}
        className="fixed z-50 bg-white dark:bg-slate-800 rounded-xl shadow-[var(--sh-md)] ring-1 ring-black/10 dark:ring-white/10 overflow-hidden min-w-[220px] animate-fade-in-up"
        style={{ left, top }}
      >
        {/* Reaction emoji row ala WA Web */}
        {showReactionRow && (
          <div className="flex items-center gap-0.5 px-2 py-2 border-b border-slate-100 dark:border-slate-700">
            {QUICK_EMOJIS.map((em) => (
              <button
                key={em}
                type="button"
                onClick={() => reactWith(em)}
                className="w-9 h-9 rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center text-[20px] transition-transform hover:scale-110 active:scale-95"
                title={`React ${em}`}
              >
                {em}
              </button>
            ))}
            <button
              type="button"
              onClick={() => {
                onOpenMoreEmoji?.();
                onClose();
              }}
              className="w-9 h-9 rounded-full hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center justify-center text-slate-500 dark:text-slate-300 transition ml-auto"
              title="Emoji lainnya"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="5" x2="12" y2="19" />
                <line x1="5" y1="12" x2="19" y2="12" />
              </svg>
            </button>
          </div>
        )}

        {/* Menu items dengan ikon */}
        <div className="py-1">
          {items.map((it, i) => {
            // Divider sebelum "Hapus" (jika bukan item pertama dan prev bukan delete)
            const addDivider =
              it.danger && i > 0 && !items[i - 1].danger;
            return (
              <div key={it.key}>
                {addDivider && (
                  <div className="my-1 border-t border-slate-100 dark:border-slate-700" />
                )}
                <button
                  type="button"
                  onClick={() => {
                    onPick(it.key);
                    onClose();
                  }}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 text-[14px] text-left transition-colors ${
                    it.danger
                      ? "text-red-600 hover:bg-red-50 dark:hover:bg-red-900/20"
                      : "text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-700"
                  }`}
                >
                  <span className="w-5 h-5 shrink-0 flex items-center justify-center opacity-80">
                    {it.icon ?? DEFAULT_ICONS[it.key]}
                  </span>
                  <span className="flex-1">{it.label}</span>
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </>
  );
}

// === Default Lucide-style icons untuk tiap MenuAction ===
function IconReply() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="9 17 4 12 9 7" />
      <path d="M20 18v-2a4 4 0 00-4-4H4" />
    </svg>
  );
}
function IconCopy() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
      <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
    </svg>
  );
}
function IconForward() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="15 17 20 12 15 7" />
      <path d="M4 18v-2a4 4 0 014-4h12" />
    </svg>
  );
}
function IconPin() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="12" y1="17" x2="12" y2="22" />
      <path d="M5 17h14v-1.76a2 2 0 00-1.11-1.79L15 12V7a1 1 0 011-1 2 2 0 00-2-2h-4a2 2 0 00-2 2 1 1 0 011 1v5l-2.89 1.45A2 2 0 005 15.24V17z" />
    </svg>
  );
}
function IconUnpin() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <line x1="2" y1="2" x2="22" y2="22" />
      <path d="M12 17v5" />
      <path d="M5 17h14" />
    </svg>
  );
}
function IconEdit() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 20h9" />
      <path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4L16.5 3.5z" />
    </svg>
  );
}
function IconSelect() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <rect x="3" y="3" width="18" height="18" rx="2" />
      <polyline points="9 12 11 14 15 10" />
    </svg>
  );
}
function IconDelete() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 6 5 6 21 6" />
      <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" />
      <path d="M10 11v6M14 11v6" />
      <path d="M9 6V4a1 1 0 011-1h4a1 1 0 011 1v2" />
    </svg>
  );
}
function IconInfo() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <circle cx="12" cy="12" r="10" />
      <line x1="12" y1="16" x2="12" y2="12" />
      <line x1="12" y1="8" x2="12.01" y2="8" />
    </svg>
  );
}
function IconArchive() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="21 8 21 21 3 21 3 8" />
      <rect x="1" y="3" width="22" height="5" />
      <line x1="10" y1="12" x2="14" y2="12" />
    </svg>
  );
}
function IconUnarchive() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polyline points="3 8 3 21 21 21 21 8" />
      <rect x="1" y="3" width="22" height="5" />
      <line x1="12" y1="10" x2="12" y2="18" />
      <polyline points="9 13 12 10 15 13" />
    </svg>
  );
}

function IconMarkUnread() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 12.5V15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h8.5" />
      <circle cx="19" cy="5" r="3" fill="currentColor" />
    </svg>
  );
}
function IconMarkRead() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
      <polyline points="8 10 11 13 16 8" />
    </svg>
  );
}
function IconBellOff() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M13.73 21a2 2 0 01-3.46 0" />
      <path d="M18.63 13A17.9 17.9 0 0118 8" />
      <path d="M6.26 6.26A5.86 5.86 0 006 8c0 7-3 9-3 9h14" />
      <path d="M18 8a6 6 0 00-9.33-5" />
      <line x1="1" y1="1" x2="23" y2="23" />
    </svg>
  );
}
function IconBell() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M18 8A6 6 0 006 8c0 7-3 9-3 9h18s-3-2-3-9" />
      <path d="M13.73 21a2 2 0 01-3.46 0" />
    </svg>
  );
}

function IconStar() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}
function IconStarOff() {
  return (
    <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
      <line x1="2" y1="2" x2="22" y2="22" />
    </svg>
  );
}
