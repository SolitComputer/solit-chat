"use client";
import { memo, useRef, useState } from "react";
import AttachmentView, { AlbumGrid } from "@/components/AttachmentView";
import { attachFallbackLabel } from "@/lib/shareAttach";
import Avatar from "@/components/Avatar";
import PollView from "@/components/PollView";
import Ticks from "@/components/Ticks";
import { avatarColor } from "@/lib/avatar";
import { formatTime } from "@/lib/format";
import type { BubbleMsg, ConvKind } from "@/lib/chatTypes";
import type { Poll } from "@/lib/polls";
import { parseMentions, type MentionMember } from "@/lib/mentions";
import { firstUrl, splitLinks } from "@/lib/links";
import LinkPreviewCard from "@/components/LinkPreviewCard";
import type { MenuAnchor } from "@/components/ContextMenu";

type Props = {
  msg: BubbleMsg;
  mine: boolean;
  conv: ConvKind;
  memberCount?: number; // group
  showSender?: boolean; // group, incoming, first in run
  consecutive?: boolean; // pesan dari sender yg sama dengan sebelumnya (rapatkan)
  replyTo?: BubbleMsg | null;
  selectMode: boolean;
  selected: boolean;
  highlight?: boolean; // hit search (dulu — jadi penanda samar di seluruh bubble)
  searchQuery?: string; // BATCH 2.4: query search aktif → highlight substring (stabilo)
  isActiveHit?: boolean; // BATCH 2.4: pesan ini = hit saat ini (current index)
  isTouch?: boolean;
  mentionMembers?: MentionMember[]; // grup: list anggota buat render @Name
  meId?: string | null; // buat deteksi "saya di-tag"
  onToggleSelect: () => void;
  // anchor = kotak bubble (cuma dikirim dari tekan lama di HP) → popup ditaruh di atas/bawah bubble.
  onOpenMenu: (x: number, y: number, anchor?: MenuAnchor) => void;
  // Popup menu (tekan lama) lagi terbuka buat pesan ini → baris di-highlight selebar layar.
  menuOpen?: boolean;
  onLongPressSelect?: () => void; // mobile: tekan lama → masuk select mode
  onSwipeReply?: () => void; // mobile: geser → reply
  onJumpReply?: (id: string) => void;
  onForward?: () => void; // teruskan pesan ini (dipakai preview foto, poin 22)
  onSendReply?: (text: string) => void | Promise<void>; // balas foto dari dalam lightbox (ala WA)
  onOpenMention?: (userId: string) => void; // pencet chip @mention → buka profil user
  onReactMessage?: (messageId: string, emoji: string) => void; // klik chip reaction → toggle react
  onPollUpdate: (poll: Poll) => void;
};

const SWIPE_TRIGGER = 60;
const SWIPE_MAX = 90;

// BATCH 2.4: pembantu split 1 segment text berdasarkan substring match
// `query` (case-insensitive). Kembalikan ReactNode[] dengan <mark> di tiap
// posisi match. Kalau `activeHit` true → kuningnya lebih tegas.
function splitHighlight(
  text: string,
  query: string,
  activeHit: boolean,
  keyPrefix: string
): React.ReactNode[] {
  if (!query) return [text];
  const q = query.trim();
  if (!q) return [text];
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  const out: React.ReactNode[] = [];
  let i = 0;
  let k = 0;
  while (i < text.length) {
    const hit = lower.indexOf(needle, i);
    if (hit < 0) {
      out.push(text.slice(i));
      break;
    }
    if (hit > i) out.push(text.slice(i, hit));
    const matchStr = text.slice(hit, hit + needle.length);
    const cls = activeHit
      ? "bg-amber-500 text-white rounded-sm px-0.5"
      : "bg-yellow-300 text-slate-900 rounded-sm px-0.5";
    out.push(
      <mark key={`${keyPrefix}-hl-${k++}`} className={cls}>
        {matchStr}
      </mark>
    );
    i = hit + needle.length;
  }
  return out;
}

// Teks + link yang bisa diklik (highlight pencarian tetap jalan, juga di dalam link).
function linkifyHighlight(
  text: string,
  query: string,
  activeHit: boolean,
  keyPrefix: string,
  mine: boolean,
  clickable: boolean
): React.ReactNode[] {
  const parts = splitLinks(text);
  if (parts.length === 1 && parts[0].kind === "text") return splitHighlight(text, query, activeHit, keyPrefix);
  const out: React.ReactNode[] = [];
  parts.forEach((p, i) => {
    const kp = `${keyPrefix}-p${i}`;
    if (p.kind === "text") {
      splitHighlight(p.text, query, activeHit, kp).forEach((n) => out.push(n));
      return;
    }
    out.push(
      <a
        key={kp}
        href={p.href}
        target="_blank"
        rel="noopener noreferrer"
        onClick={(e) => {
          e.stopPropagation();
          if (!clickable) e.preventDefault(); // select mode → tap = pilih pesan, bukan buka link
        }}
        className={`underline underline-offset-2 break-all ${mine ? "text-white decoration-white/60" : "text-sky-700 decoration-sky-700/40"}`}
      >
        {splitHighlight(p.text, query, activeHit, kp)}
      </a>
    );
  });
  return out;
}

// Render konten pesan: text biasa + chip @mention / @all. Chip di-highlight
// kuat kalau target tag = diri sendiri (berlaku juga untuk @all).
function renderContentWithMentions(
  content: string,
  members: MentionMember[],
  meId: string | null,
  mine: boolean,
  onOpenMention?: (userId: string) => void,
  clickable?: boolean,
  searchQuery?: string,
  isActiveHit?: boolean
): React.ReactNode[] {
  const segs = parseMentions(content, members);
  if (segs.length === 0) {
    // Nggak ada mention → scan seluruh content untuk highlight.
    return linkifyHighlight(content, searchQuery ?? "", !!isActiveHit, "all", mine, clickable !== false);
  }
  const out: React.ReactNode[] = [];
  segs.forEach((s, i) => {
    if (s.kind === "text") {
      // Tiap segment text juga di-split untuk substring match.
      linkifyHighlight(s.text, searchQuery ?? "", !!isActiveHit, `t-${i}`, mine, clickable !== false).forEach((n) => out.push(n));
      return;
    }
    if (s.kind === "mention-all") {
      // "@all" — buat semua anggota = highlight untuk semua (termasuk diri sendiri).
      out.push(
        <span
          key={`m-${i}`}
          className={
            mine
              ? "font-semibold bg-white/20 rounded px-1"
              : "font-semibold bg-amber-100 text-amber-800 rounded px-1"
          }
        >
          {s.raw}
        </span>
      );
      return;
    }
    const isMe = !!meId && s.user_id === meId;
    const mentionCls = isMe
      ? mine
        ? "font-semibold bg-white/30 rounded px-1"
        : "font-semibold bg-amber-100 text-amber-800 rounded px-1"
      : mine
        ? "font-semibold underline decoration-white/50 underline-offset-2"
        : "font-semibold text-[color:var(--brand-700)]";
    if (clickable && onOpenMention && s.user_id) {
      const uid = s.user_id;
      out.push(
        <span
          key={`m-${i}`}
          role="button"
          onClick={(e) => {
            e.stopPropagation();
            onOpenMention(uid);
          }}
          className={`${mentionCls} cursor-pointer`}
        >
          {s.raw}
        </span>
      );
    } else {
      out.push(
        <span key={`m-${i}`} className={mentionCls}>
          {s.raw}
        </span>
      );
    }
  });
  return out;
}

function MessageBubble({
  msg,
  mine,
  conv,
  memberCount,
  showSender,
  consecutive,
  replyTo,
  selectMode,
  selected,
  highlight,
  searchQuery,
  isActiveHit,
  isTouch,
  mentionMembers,
  meId,
  onToggleSelect,
  onOpenMenu,
  onLongPressSelect,
  onSwipeReply,
  onJumpReply,
  onForward,
  onSendReply,
  onOpenMention,
  onReactMessage,
  onPollUpdate,
  menuOpen,
}: Props) {
  const bubbleRef = useRef<HTMLDivElement>(null);
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const moved = useRef(false);
  const startX = useRef(0);
  const startY = useRef(0);
  const [dragX, setDragX] = useState(0);
  const swipeLocked = useRef(false);

  function onContextMenu(e: React.MouseEvent) {
    // Desktop (mouse) → popup context-menu klik-kanan.
    e.preventDefault();
    if (selectMode || isTouch) return;
    onOpenMenu(e.clientX, e.clientY);
  }
  function onTouchStart(e: React.TouchEvent) {
    moved.current = false;
    swipeLocked.current = false;
    const t = e.touches[0];
    startX.current = t.clientX;
    startY.current = t.clientY;
    if (selectMode) return;
    longPressRef.current = setTimeout(() => {
      if (!moved.current && !swipeLocked.current) {
        if (typeof navigator !== "undefined" && "vibrate" in navigator) {
          try { (navigator as any).vibrate?.(10); } catch { /* noop */ }
        }
        // Long press (mobile) & right-click (desktop) sama: buka context menu
        // dengan reaction row + menu items (ala WA mobile & WA Web).
        // Masuk multi-select mode sekarang via menu item "Pilih" di dalamnya.
        const r = bubbleRef.current?.getBoundingClientRect();
        onOpenMenu(
          startX.current,
          startY.current,
          r ? { top: r.top, bottom: r.bottom, left: r.left, right: r.right } : undefined
        );
      }
    }, 450);
  }
  function clearLong() {
    if (longPressRef.current) {
      clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  }
  function onTouchMove(e: React.TouchEvent) {
    const t = e.touches[0];
    const dx = t.clientX - startX.current;
    const dy = t.clientY - startY.current;
    // Deteksi gerakan apapun — batal long-press
    if (Math.abs(dx) > 6 || Math.abs(dy) > 6) {
      moved.current = true;
      clearLong();
    }
    // Swipe horizontal murni + arah kanan positif (ke dalam) → reply gesture.
    // Buat outgoing bubble (mine), swipe KIRI; buat incoming (!mine), swipe KANAN.
    if (!selectMode && onSwipeReply && !swipeLocked.current) {
      if (Math.abs(dx) > Math.abs(dy) * 1.5) {
        const effective = mine ? -dx : dx;
        if (effective > 10) {
          setDragX(Math.min(effective, SWIPE_MAX));
        } else {
          setDragX(0);
        }
      }
    }
  }
  function onTouchEnd() {
    clearLong();
    if (dragX >= SWIPE_TRIGGER && onSwipeReply) {
      swipeLocked.current = true;
      onSwipeReply();
    }
    setDragX(0);
  }

  function onClick() {
    if (selectMode) onToggleSelect();
  }

  // ticks — selalu ✓✓: abu kalau belum dibaca, biru kalau sudah dibaca.
  let tickState: "sent" | "delivered" | "read" | null = null;
  if (mine && !msg.is_deleted) {
    if (conv === "dm") {
      tickState = msg.is_read ? "read" : "delivered";
    } else {
      const others = Math.max(0, (memberCount ?? 0) - 1);
      const rc = msg.read_count ?? 0;
      // Biru hanya kalau SEMUA anggota lain sudah baca; selain itu abu (✓✓).
      tickState = others > 0 && rc >= others ? "read" : "delivered";
    }
  }

  // Video note = lingkaran telanjang ala WhatsApp: tanpa bubble (bg/padding/ring/corner).
  // Timestamp + ticks dipindah ke BAWAH lingkaran (bukan di dalam kotak bubble).
  const isVideoNote =
    !msg.is_deleted &&
    msg.attachment_type === "video_note" &&
    !!msg.attachment_url;

  // "Media polos" = foto/video/album TANPA caption/reply/forward/poll/nama-pengirim.
  // → tampil full-bleed tanpa bingkai bubble teal (ala WA), timestamp overlay di media.
  const _mt = (msg.attachment_type || "").toLowerCase();
  const _mn = msg.attachment_name || "";
  const singleVisual =
    !!msg.attachment_url &&
    (_mt === "image" ||
      _mt === "gif" ||
      _mt === "video" ||
      _mt.startsWith("image/") ||
      _mt.startsWith("video/") ||
      /\.(jpe?g|png|webp|heic|heif|bmp|avif|svg|tiff?|gif|mp4|mov|m4v|webm|mkv|avi|3gp|3g2)$/i.test(_mn));
  const isAlbum =
    Array.isArray(msg.attachments_signed) && msg.attachments_signed.length > 0;
  const previewUrl =
    !msg.is_deleted && !msg.attachment_url && !isAlbum && !msg.poll_id ? firstUrl(msg.content) : null;
  const groupNameShown = conv === "group" && !mine;
  const isPlainMedia =
    !msg.is_deleted &&
    !isVideoNote &&
    (isAlbum || singleVisual) &&
    !msg.content &&
    !msg.poll &&
    !msg.poll_id &&
    !replyTo &&
    !msg.is_forwarded &&
    !groupNameShown;

  // Video di bubble sekarang cuma thumbnail (tanpa bar kontrol bawaan) → timestamp
  // overlay di bawah-kanan seperti foto (durasi video di bawah-kiri).

  // Radius dinamis — pesan "nyambung" dari sender sama di-rapetin corner-nya
  // ala Telegram/iMessage: tail ada di pesan pertama, sisanya smooth.
  const cornerClass = mine
    ? consecutive
      ? "rounded-2xl rounded-tr-md"
      : "rounded-2xl rounded-tr-sm"
    : consecutive
      ? "rounded-2xl rounded-tl-md"
      : "rounded-2xl rounded-tl-sm";
  // bubble-out = teal solid putih; bubble-in = putih + border halus.
  const toneClass = mine ? "bubble-out" : "bubble-in ring-1 ring-[color:var(--bubble-in-ring)]";
  const bubbleClass = (isVideoNote || isPlainMedia)
    ? [
        "relative max-w-[78%] md:max-w-[65%]",
        isPlainMedia && highlight ? "rounded-2xl ring-2 ring-amber-400" : "",
      ]
        .filter(Boolean)
        .join(" ")
    : [
        "relative max-w-[78%] md:max-w-[65%] px-2 py-1.5 text-[14px]",
        cornerClass,
        toneClass,
        highlight ? "!ring-2 !ring-amber-400 !bg-amber-50/90 !text-slate-900" : "",
      ]
        .filter(Boolean)
        .join(" ");

  const translateX = mine ? -dragX : dragX;
  const swipeIntent = dragX >= SWIPE_TRIGGER;

  // Spasi antar bubble: rapat kalau consecutive, lega kalau bukan.
  const wrapSpacing = consecutive ? "mt-[2px]" : "mt-1.5";
  // Kalau ada reaction chip (absolute -bottom-2.5 keluar bubble ~10px), kasih
  // space ekstra supaya chip nggak ketutup bubble berikutnya (ala WA Web).
  const hasReactions =
    !msg.is_deleted && Array.isArray(msg.reactions) && msg.reactions.length > 0;
  const wrapExtraBottom = hasReactions ? "mb-3" : "";

  return (
    <div
      id={`msg-${msg.id}`}
      className={`msg-row relative flex ${mine ? "justify-end" : "justify-start"} items-end gap-1 scroll-mt-20 ${wrapSpacing} ${wrapExtraBottom} transition-colors ${
        selectMode ? "cursor-pointer" : ""
      } ${selected ? "-mx-4 px-4 bg-[color:var(--brand-50)]" : ""} ${menuOpen && !selected ? "msg-pressed -mx-4 px-4" : ""}`}
      onClick={onClick}
    >
      {/* Swipe hint icon */}
      {dragX > 0 && (
        <div
          className={`absolute top-1/2 -translate-y-1/2 ${
            mine ? "right-1" : "left-1"
          } w-8 h-8 rounded-full bg-[color:var(--brand-700)] text-white flex items-center justify-center transition-opacity`}
          style={{ opacity: Math.min(1, dragX / SWIPE_TRIGGER) }}
          aria-hidden
        >
          <svg
            width="16"
            height="16"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth={swipeIntent ? 3 : 2}
            strokeLinecap="round"
            strokeLinejoin="round"
          >
            <polyline points="9 17 4 12 9 7" />
            <path d="M20 18v-2a4 4 0 00-4-4H4" />
          </svg>
        </div>
      )}

      {conv === "group" && !mine && (
        <div className="mb-0.5 shrink-0" style={{ visibility: showSender ? "visible" : "hidden" }}>
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (msg.sender_id) onOpenMention?.(msg.sender_id);
            }}
            disabled={!showSender || !msg.sender_id}
            className="block rounded-full hover:ring-2 hover:ring-[color:var(--brand-300)] transition cursor-pointer disabled:cursor-default"
            title={msg.sender_name ? `Lihat profil ${msg.sender_name}` : undefined}
          >
            <Avatar
              id={msg.sender_id}
              name={msg.sender_name ?? "—"}
              photoUrl={msg.sender_photo_url ?? null}
              size={28}
            />
          </button>
        </div>
      )}
      <div
        ref={bubbleRef}
        className={bubbleClass}
        onContextMenu={onContextMenu}
        onTouchStart={onTouchStart}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
        onTouchMove={onTouchMove}
        style={{
          transform: `translateX(${translateX}px)`,
          transition: dragX === 0 ? "transform 160ms ease-out" : "none",
        }}
      >
        {/* Badge pin pojok (lama) di-REMOVE — digantikan icon pin inline di meta row (lihat bawah).
            Pattern WA Web: pin ditandai subtle di dekat timestamp, bukan badge brand-color besar. */}
        {conv === "group" && !mine && ( 
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              if (msg.sender_id) onOpenMention?.(msg.sender_id);
            }}
            className="block text-left text-[12px] font-semibold px-1.5 pb-0.5 hover:underline cursor-pointer"
            style={{ color: avatarColor(msg.sender_id) }}
            title={`Lihat profil ${msg.sender_name ?? ""}`}
          >
            {msg.sender_name ?? "—"}
          </button>
        )}

        {/* Forwarded label ala Telegram — "↱ Diteruskan dari {nama}" */}
        {msg.is_forwarded && !msg.is_deleted && (
          <div
            className={`flex items-center gap-1.5 px-1.5 pt-0.5 pb-1 text-[12px] italic ${
              mine ? "text-white/80" : "text-slate-500"
            }`}
          >
            <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 17 20 12 15 7" />
              <path d="M4 18v-2a4 4 0 014-4h12" />
            </svg>
            <span>
              Diteruskan
              {msg.forwarded_from_name && (
                <>
                  {" "}dari{" "}
                  <span className={`font-semibold ${mine ? "text-white" : "text-slate-700"}`}>
                    {msg.forwarded_from_name}
                  </span>
                </>
              )}
            </span>
          </div>
        )}

        {replyTo && !msg.is_deleted && (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation();
              onJumpReply?.(replyTo.id);
            }}
            className={`w-full text-left mx-0 mb-1 rounded-md px-2 py-1.5 border-l-[3px] ${
              isVideoNote
                ? "bg-white/95 border-[color:var(--brand-600)] shadow-[var(--sh-xs)]"
                : mine
                  ? "bg-white/15 border-white/70"
                  : "bg-slate-50 border-[color:var(--brand-600)]"
            }`}
          >
            <div
              className={`text-[11px] font-semibold truncate ${mine && !isVideoNote ? "text-white/90" : ""}`}
              style={mine && !isVideoNote ? undefined : { color: avatarColor(replyTo.sender_id) }}
            >
              {replyTo.sender_name ?? (replyTo.sender_id ? "Pengguna" : "")}
            </div>
            <div className={`text-[12px] truncate italic app-text-scale ${mine && !isVideoNote ? "text-white/80" : "text-slate-600"}`}>
              {replyTo.is_deleted
                ? "Pesan ini telah dihapus"
                : (replyTo.content ||
                    (replyTo.attachment_type === "image"
                      ? "📷 Foto"
                      : replyTo.attachment_type === "video_note"
                      ? "📹 Pesan Kamera"
                      : replyTo.attachment_type === "video"
                      ? "🎬 Video"
                      : replyTo.attachment_type === "gif"
                      ? "🖼️ GIF"
                      : replyTo.attachment_type === "voice"
                      ? "🎙️ Pesan Suara"
                      : replyTo.attachment_type
                      ? attachFallbackLabel(replyTo.attachment_type, replyTo.attachment_name)
                      : replyTo.poll_id
                      ? "📊 Polling"
                      : "..."))}
            </div>
          </button>
        )}

        {msg.is_deleted ? (
          <div className="px-1.5 py-0.5 app-text-scale">
            <i className={mine ? "text-white/70" : "text-slate-500"}>Pesan ini telah dihapus</i>
          </div>
        ) : (
          <>
            {Array.isArray(msg.attachments_signed) && msg.attachments_signed.length > 0 ? (
              <AlbumGrid
                items={msg.attachments_signed}
                senderName={mine ? "Anda" : (msg.sender_name ?? "")}
                sentAt={msg.created_at}
                bleed={isPlainMedia}
                onSendReply={onSendReply}
              />
            ) : msg.attachment_url ? (
              <AttachmentView
                url={msg.attachment_signed_url ?? null}
                type={msg.attachment_type}
                name={msg.attachment_name}
                size={msg.attachment_size}
                duration={msg.attachment_duration}
                tone={mine ? "out" : "in"}
                caption={msg.content}
                senderName={mine ? "Anda" : (msg.sender_name ?? "")}
                sentAt={msg.created_at}
                bleed={isPlainMedia}
                onForward={onForward}
                onSendReply={onSendReply}
              />
            ) : null}
            {msg.poll && (
              <PollView poll={msg.poll} tone={mine ? "out" : "in"} onVoted={onPollUpdate} />
            )}
            {/* Pratinjau link: pesan teks biasa (tanpa lampiran/album/polling) yang ada URL-nya. */}
            {previewUrl && (
              <LinkPreviewCard url={previewUrl} tone={mine ? "out" : "in"} clickable={!selectMode} />
            )}
            {msg.content && (
              <div className="whitespace-pre-wrap break-words px-1.5 py-0.5 app-text-scale">
                {renderContentWithMentions(msg.content, mentionMembers ?? [], meId ?? null, mine, onOpenMention, !selectMode, searchQuery, isActiveHit)}
              </div>
            )}
          </>
        )}

        <div
          className={`flex items-center gap-1 text-[10px] ${
            isVideoNote
              ? `${mine ? "justify-end" : "justify-start"} pt-1 text-slate-600 [text-shadow:0_1px_1px_rgba(255,255,255,0.6)]`
              : isPlainMedia
                ? `absolute right-1 z-10 justify-end px-1.5 py-0.5 rounded-full bg-black/45 text-white pointer-events-none bottom-1`
                : `justify-end pl-2 pr-1 pt-0.5 ${mine ? "text-white/80" : "text-slate-500"}`
          }`}
        >
          {msg.edited_at && !msg.is_deleted && (
            <span className="italic opacity-80">diedit</span>
          )}
          {/* Pin icon INLINE ala WA Web — muncul kalau pesan ter-pin.
              - fill="currentColor" → auto-inherit warna meta row (putih/80 di bubble sendiri,
                slate-500 di bubble lawan, slate-600 di video note).
              - opacity-80 → sedikit lebih subtle dari timestamp, nggak bersaing sama ticks.
              - 11px → selaras sama font-size meta row (text-[10px]).
              - shrink-0 → nggak ikut collapse kalau bubble sempit. */}
          {/* ⭐ Pesan berbintang (per-user) — ala WA, di kiri jam. */}
          {msg.starred && !msg.is_deleted && (
            <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" className="opacity-80 shrink-0" aria-label="Berbintang">
              <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
            </svg>
          )}
          {msg.pinned_at && !msg.is_deleted && (
            <svg
              width="11"
              height="11"
              viewBox="0 0 24 24"
              fill="currentColor"
              className="opacity-80 shrink-0"
              aria-label="Dipin"
            >
              <path d="M16 9V4h1c.55 0 1-.45 1-1s-.45-1-1-1H7c-.55 0-1 .45-1 1s.45 1 1 1h1v5c0 1.66-1.34 3-3 3v2h5.97v7l1 1 1-1v-7H19v-2c-1.66 0-3-1.34-3-3z" />
            </svg>
          )}
          <span className="tabular-nums">{formatTime(msg.created_at)}</span>
          {tickState && <Ticks state={tickState} inverted={isPlainMedia || (!isVideoNote && mine)} />}
        </div>

        {/* Reaction chip ala WA Web — pill putih overlap di pojok bawah bubble */}
        {!msg.is_deleted && Array.isArray(msg.reactions) && msg.reactions.length > 0 && (
          <div
            className={`absolute -bottom-2.5 ${
              mine ? "right-2" : "left-2"
            } flex items-center gap-0.5 bg-white dark:bg-slate-700 rounded-full pl-1 pr-1.5 py-0.5 shadow-[var(--sh-sm)] ring-1 ring-black/5 dark:ring-white/10 z-10 animate-fade-in`}
          >
            {msg.reactions.map((r) => (
              <button
                key={r.emoji}
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onReactMessage?.(msg.id, r.emoji);
                }}
                className={`flex items-center gap-0.5 px-1 py-0.5 rounded-full text-[12px] leading-none hover:bg-slate-100 dark:hover:bg-slate-600 active:scale-95 transition ${
                  r.me
                    ? "font-semibold text-[color:var(--brand-700)] dark:text-[color:var(--brand-300)]"
                    : "text-slate-700 dark:text-slate-200"
                }`}
                title={`${r.count} react ${r.emoji}${r.me ? " (termasuk kamu)" : ""} — klik untuk ${r.me ? "hapus" : "tambah"}`}
              >
                <span className="text-[14px] leading-none">{r.emoji}</span>
                {r.count > 1 && <span className="font-medium tabular-nums">{r.count}</span>}
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// Parent (DmRoom/GroupRoom) ngasih callback inline → referensi fungsi ganti tiap
// render. Comparator ini abaikan semua prop yang namanya diawali `on` (callback)
// dan shallow-compare sisanya. `msg` cukup dibandingkan by-reference karena
// parent nge-set pesan baru lewat state baru (bukan mutasi).
function areEqual(prev: Readonly<Props>, next: Readonly<Props>): boolean {
  const keys = Object.keys(next) as Array<keyof Props>;
  for (const k of keys) {
    if (typeof k === "string" && k.startsWith("on")) continue;
    if ((prev as Record<string, unknown>)[k as string] !== (next as Record<string, unknown>)[k as string]) {
      return false;
    }
  }
  return Object.keys(prev).length === Object.keys(next).length;
}

export default memo(MessageBubble, areEqual);