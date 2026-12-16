"use client";
import { useRef } from "react";
import AttachmentView from "@/components/AttachmentView";
import PollView from "@/components/PollView";
import Ticks from "@/components/Ticks";
import { avatarColor } from "@/lib/avatar";
import { formatTime } from "@/lib/format";
import type { BubbleMsg, ConvKind } from "@/lib/chatTypes";
import type { Poll } from "@/lib/polls";

type Props = {
  msg: BubbleMsg;
  mine: boolean;
  conv: ConvKind;
  memberCount?: number; // group
  showSender?: boolean; // group, incoming, first in run
  replyTo?: BubbleMsg | null;
  selectMode: boolean;
  selected: boolean;
  onToggleSelect: () => void;
  onOpenMenu: (x: number, y: number) => void;
  onJumpReply?: (id: string) => void;
  onPollUpdate: (poll: Poll) => void;
};

export default function MessageBubble({
  msg,
  mine,
  conv,
  memberCount,
  showSender,
  replyTo,
  selectMode,
  selected,
  onToggleSelect,
  onOpenMenu,
  onJumpReply,
  onPollUpdate,
}: Props) {
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moved = useRef(false);

  function onContextMenu(e: React.MouseEvent) {
    e.preventDefault();
    if (selectMode) return;
    onOpenMenu(e.clientX, e.clientY);
  }
  function onTouchStart(e: React.TouchEvent) {
    if (selectMode) return;
    moved.current = false;
    const t = e.touches[0];
    const x = t.clientX;
    const y = t.clientY;
    longPressRef.current = setTimeout(() => {
      if (!moved.current) {
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          try { (navigator as any).vibrate?.(10); } catch { /* noop */ }
        }
        onOpenMenu(x, y);
      }
    }, 450);
  }
  function clearLong() {
    if (longPressRef.current) {
      clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  }
  function onTouchMove() {
    moved.current = true;
    clearLong();
  }

  function onClick() {
    if (selectMode) onToggleSelect();
  }

  // ticks
  let tickState: "sent" | "delivered" | "read" | null = null;
  if (mine && !msg.is_deleted) {
    if (conv === "dm") {
      tickState = msg.is_read ? "read" : "sent";
    } else {
      const others = Math.max(0, (memberCount ?? 0) - 1);
      const rc = msg.read_count ?? 0;
      if (rc === 0) tickState = "sent";
      else if (rc < others) tickState = "delivered";
      else tickState = "read";
    }
  }

  const bubbleBase = mine
    ? "bg-gradient-to-br from-[#cffafe] to-[#e0f2fe] text-slate-900"
    : "bg-white text-slate-900";
  const bubbleClass = `relative max-w-[78%] rounded-xl px-2 py-1.5 text-[14px] shadow-sm ring-1 ${
    mine ? "ring-cyan-100" : "ring-slate-200"
  } ${bubbleBase} ${selected ? "ring-2 ring-[#0891b2]" : ""}`;

  return (
    <div
      id={`msg-${msg.id}`}
      className={`flex ${mine ? "justify-end" : "justify-start"} items-end gap-1 scroll-mt-20`}
      onClick={onClick}
    >
      {selectMode && (
        <input
          type="checkbox"
          checked={selected}
          onChange={() => onToggleSelect()}
          className="w-4 h-4 accent-[#0891b2] mb-2"
          onClick={(e) => e.stopPropagation()}
        />
      )}
      <div
        className={bubbleClass}
        onContextMenu={onContextMenu}
        onTouchStart={onTouchStart}
        onTouchEnd={clearLong}
        onTouchCancel={clearLong}
        onTouchMove={onTouchMove}
      >
        {msg.pinned_at && !msg.is_deleted && (
          <div
            className="absolute -top-1.5 -right-1.5 w-5 h-5 rounded-full bg-[#0e7490] text-white flex items-center justify-center shadow"
            title="Dipin"
          >
            <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <line x1="12" y1="17" x2="12" y2="22" />
              <path d="M5 17h14v-1.76a2 2 0 00-1.11-1.79L15 12V7a1 1 0 011-1 2 2 0 00-2-2h-4a2 2 0 00-2 2 1 1 0 011 1v5l-2.89 1.45A2 2 0 005 15.24V17z" />
            </svg>
          </div>
        )}

        {conv === "group" && !mine && showSender && (
          <div
            className="text-[12px] font-semibold px-1.5 pb-0.5"
            style={{ color: avatarColor(msg.sender_id) }}
          >
            {msg.sender_name ?? "—"}
          </div>
        )}

        {replyTo && !msg.is_deleted && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onJumpReply?.(replyTo.id);
            }}
            className="w-full text-left mx-0 mb-1 bg-black/5 border-l-4 border-[#0e7490] rounded px-2 py-1"
          >
            <div
              className="text-[11px] font-semibold truncate"
              style={{ color: avatarColor(replyTo.sender_id) }}
            >
              {replyTo.sender_name ?? (replyTo.sender_id ? "Pengguna" : "")}
            </div>
            <div className="text-[12px] text-slate-600 truncate italic">
              {replyTo.is_deleted
                ? "Pesan ini telah dihapus"
                : (replyTo.content ||
                    (replyTo.attachment_type === "image"
                      ? "📷 Foto"
                      : replyTo.attachment_type === "video"
                      ? "🎬 Video"
                      : replyTo.attachment_type === "gif"
                      ? "🖼️ GIF"
                      : replyTo.attachment_type
                      ? `📎 ${replyTo.attachment_name ?? "Lampiran"}`
                      : replyTo.poll_id
                      ? "📊 Polling"
                      : "..."))}
            </div>
          </button>
        )}

        {msg.is_deleted ? (
          <div className="px-1.5 py-0.5">
            <i className="text-slate-500">Pesan ini telah dihapus</i>
          </div>
        ) : (
          <>
            {msg.attachment_url && (
              <AttachmentView
                url={msg.attachment_signed_url ?? null}
                type={msg.attachment_type}
                name={msg.attachment_name}
                size={msg.attachment_size}
                tone={mine ? "out" : "in"}
              />
            )}
            {msg.poll && (
              <PollView poll={msg.poll} tone={mine ? "out" : "in"} onVoted={onPollUpdate} />
            )}
            {msg.content && (
              <div className="whitespace-pre-wrap break-words px-1.5 py-0.5">
                {msg.content}
              </div>
            )}
          </>
        )}

        <div className="flex items-center justify-end gap-1 pl-2 pr-1 pt-0.5 text-[10px] text-slate-500">
          {msg.edited_at && !msg.is_deleted && (
            <span className="italic">diedit</span>
          )}
          <span>{formatTime(msg.created_at)}</span>
          {tickState && <Ticks state={tickState} />}
        </div>
      </div>
    </div>
  );
}
