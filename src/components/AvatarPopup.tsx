"use client";
// BATCH 3 #2 — Popup foto profil ala WhatsApp.
// Tap avatar lawan di header DM atau row daftar chat → popup:
//   - foto diperbesar (lingkaran),
//   - 2 ikon aksi di bawah: "Chat" (buka DM) & "Info" (buka profil penuh).
// Klik di luar / Esc / back Android → tutup.
// kind="group": foto profil GRUP (avatar_url grup) — "Chat" buka grup,
// "Info" buka Info Grup.
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import Avatar from "@/components/Avatar";
import PhotoViewer from "@/components/PhotoViewer";

type Props = {
  user: {
    id: string;
    name: string;
    role?: string | null;
    profile_photo_url?: string | null;
  };
  onClose: () => void;
  onChat: () => void;
  onInfo: () => void;
  kind?: "user" | "group";
  // Posisi avatar yang di-tap (viewport) → animasi foto "membesar" dari situ (ala WA).
  origin?: PopupOrigin | null;
};

export type PopupOrigin = { x: number; y: number; width: number; height: number };

/** Ambil posisi elemen avatar yang di-tap buat prop `origin`. */
export function originFrom(el: Element | null | undefined): PopupOrigin | null {
  if (!el) return null;
  const r = el.getBoundingClientRect();
  return r.width > 0 ? { x: r.left, y: r.top, width: r.width, height: r.height } : null;
}

const prefersReducedMotion = () =>
  typeof window !== "undefined" &&
  typeof window.matchMedia === "function" &&
  window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export default function AvatarPopup({ user, onClose, onChat, onInfo, kind = "user", origin = null }: Props) {
  const isGroup = kind === "group";
  const backdropRef = useRef<HTMLDivElement>(null);
  const cardRef = useRef<HTMLDivElement>(null);
  const photoRef = useRef<HTMLDivElement>(null);
  const closingRef = useRef(false);

  // FLIP: kartu diskalakan dengan titik pusat di tengah foto, lalu digeser
  // supaya foto pas menimpa avatar asal → dianimasikan ke posisi normal.
  function flipFrames(): Keyframe[] | null {
    const card = cardRef.current;
    const photo = photoRef.current;
    if (!origin || !card || !photo || typeof card.animate !== "function") return null;
    const c = card.getBoundingClientRect();
    const p = photo.getBoundingClientRect();
    if (p.width <= 0) return null;
    const s = Math.max(0.05, origin.width / p.width);
    const pcx = p.left + p.width / 2;
    const pcy = p.top + p.height / 2;
    card.style.transformOrigin = `${pcx - c.left}px ${pcy - c.top}px`;
    const dx = origin.x + origin.width / 2 - pcx;
    const dy = origin.y + origin.height / 2 - pcy;
    return [
      { transform: `translate(${dx}px, ${dy}px) scale(${s})`, opacity: 0.4 },
      { transform: "none", opacity: 1 },
    ];
  }

  // Animasi buka (sebelum paint, biar nggak kedip di posisi akhir).
  useLayoutEffect(() => {
    if (prefersReducedMotion()) return;
    backdropRef.current?.animate?.([{ opacity: 0 }, { opacity: 1 }], { duration: 200, easing: "ease-out" });
    const frames = flipFrames();
    if (frames) {
      cardRef.current?.animate(frames, { duration: 260, easing: "cubic-bezier(0.2, 0.8, 0.2, 1)" });
    } else {
      cardRef.current?.animate?.(
        [{ opacity: 0, transform: "scale(0.92)" }, { opacity: 1, transform: "none" }],
        { duration: 180, easing: "ease-out" }
      );
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Tutup dengan animasi balik ke avatar (tap luar / Esc / back).
  function requestClose() {
    if (closingRef.current) return;
    closingRef.current = true;
    const frames = prefersReducedMotion() ? null : flipFrames();
    const card = cardRef.current;
    const backdrop = backdropRef.current;
    if (!frames || !card) {
      onClose();
      return;
    }
    const opts: KeyframeAnimationOptions = { duration: 180, easing: "cubic-bezier(0.4, 0, 1, 1)", fill: "forwards" };
    const anims = [card.animate([...frames].reverse(), opts)];
    if (backdrop?.animate) anims.push(backdrop.animate([{ opacity: 1 }, { opacity: 0 }], opts));
    Promise.all(anims.map((a) => a.finished)).then(onClose, onClose);
  }
  // Tap foto → layar penuh (ala WA). Tutup layar penuh = tutup popup juga.
  const [showFull, setShowFull] = useState(false);
  // Esc tutup; Android back tutup.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") requestClose();
    }
    function onBack(e: Event) {
      const ev = e as CustomEvent<{ handled: { v: boolean } }>;
      requestClose();
      ev.detail.handled.v = true;
    }
    window.addEventListener("keydown", onKey);
    window.addEventListener("app:back", onBack as EventListener);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("app:back", onBack as EventListener);
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-[60] flex items-center justify-center p-6"
      onClick={requestClose}
      role="dialog"
      aria-modal="true"
    >
      {/* Latar terpisah biar bisa di-fade sendiri tanpa ikut kartu. */}
      <div ref={backdropRef} className="absolute inset-0 bg-black/70 backdrop-blur-sm" aria-hidden="true" />
      <div
        ref={cardRef}
        className="relative bg-white rounded-2xl w-full max-w-xs overflow-hidden shadow-2xl will-change-transform"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Nama di header */}
        <div className="px-4 py-3 border-b border-slate-100">
          <div className="text-[15px] font-semibold text-slate-900 truncate">{user.name}</div>
          {user.role && (
            <div className="text-[12px] text-slate-500 truncate">{user.role}</div>
          )}
        </div>

        {/* Foto diperbesar */}
        <div className="bg-slate-50 flex items-center justify-center p-4">
          <div ref={photoRef} className="leading-none">
          {user.profile_photo_url ? (
            <button
              type="button"
              onClick={() => setShowFull(true)}
              className={`${isGroup ? "rounded-2xl" : "rounded-full"} active:scale-[0.98] transition`}
              aria-label="Lihat foto layar penuh"
              title="Lihat foto layar penuh"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={user.profile_photo_url}
                alt={user.name}
                className={`w-56 h-56 object-cover bg-slate-200 ${isGroup ? "rounded-2xl" : "rounded-full"}`}
                referrerPolicy="no-referrer"
              />
            </button>
          ) : (
            <Avatar
              id={isGroup ? `group:${user.id}` : user.id}
              name={user.name}
              photoUrl={null}
              size={224}
              shape={isGroup ? "square" : "circle"}
            />
          )}
          </div>
        </div>

        {/* 2 ikon aksi */}
        <div className="grid grid-cols-2 border-t border-slate-100">
          <button
            type="button"
            onClick={() => {
              onClose();
              onChat();
            }}
            className="flex flex-col items-center gap-1 py-3 hover:bg-slate-50 active:bg-slate-100 transition text-[color:var(--brand-700)]"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
            </svg>
            <span className="text-[12px] font-medium">Chat</span>
          </button>
          <button
            type="button"
            onClick={() => {
              onClose();
              onInfo();
            }}
            className="flex flex-col items-center gap-1 py-3 hover:bg-slate-50 active:bg-slate-100 transition text-[color:var(--brand-700)] border-l border-slate-100"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <line x1="12" y1="16" x2="12" y2="12" />
              <line x1="12" y1="8" x2="12.01" y2="8" />
            </svg>
            <span className="text-[12px] font-medium">Info</span>
          </button>
        </div>
      </div>
      {showFull && user.profile_photo_url && (
        <PhotoViewer
          src={user.profile_photo_url}
          title={user.name}
          subtitle={user.role ?? null}
          onClose={() => {
            setShowFull(false);
            onClose();
          }}
        />
      )}
    </div>
  );
}
