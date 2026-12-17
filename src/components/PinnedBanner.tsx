"use client";
import type { BubbleMsg } from "@/lib/chatTypes";

type Props = {
  pinned: BubbleMsg[];
  onJump: (id: string) => void;
  onUnpin: (id: string) => void;
};

function previewOf(m: BubbleMsg): string {
  if (m.is_deleted) return "Pesan dihapus";
  const t = (m.content ?? "").trim();
  if (t) return t;
  if (m.poll_id) return "📊 Polling";
  if (m.attachment_type === "image") return "📷 Foto";
  if (m.attachment_type === "video") return "🎬 Video";
  if (m.attachment_type === "gif") return "🖼️ GIF";
  if (m.attachment_type) return `📎 ${m.attachment_name ?? "Lampiran"}`;
  return "";
}

export default function PinnedBanner({ pinned, onJump, onUnpin }: Props) {
  if (pinned.length === 0) return null;
  const head = pinned[0];
  return (
    <div className="bg-white/95 backdrop-blur border-b border-[color:var(--border-default)] px-3 py-1.5 flex items-center gap-2">
      <div className="text-[color:var(--brand-600)] shrink-0">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <line x1="12" y1="17" x2="12" y2="22" />
          <path d="M5 17h14v-1.76a2 2 0 00-1.11-1.79L15 12V7a1 1 0 011-1 2 2 0 00-2-2h-4a2 2 0 00-2 2 1 1 0 011 1v5l-2.89 1.45A2 2 0 005 15.24V17z" />
        </svg>
      </div>
      <button
        type="button"
        onClick={() => onJump(head.id)}
        className="flex-1 min-w-0 text-left"
      >
        <div className="text-[11px] text-[color:var(--brand-700)] font-semibold uppercase tracking-wide">
          Pesan Ter-pin {pinned.length > 1 && `(${pinned.length})`}
        </div>
        <div className="text-[13px] text-slate-700 truncate">{previewOf(head)}</div>
      </button>
      <button
        type="button"
        onClick={() => onUnpin(head.id)}
        className="text-xs text-slate-500 hover:text-red-500 shrink-0 px-1"
        title="Lepas pin"
      >
        Unpin
      </button>
    </div>
  );
}
