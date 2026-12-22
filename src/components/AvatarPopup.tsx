"use client";
// BATCH 3 #2 — Popup foto profil ala WhatsApp.
// Tap avatar lawan di header DM atau row daftar chat → popup:
//   - foto diperbesar (lingkaran),
//   - 2 ikon aksi di bawah: "Chat" (buka DM) & "Info" (buka profil penuh).
// Klik di luar / Esc / back Android → tutup.
import { useEffect } from "react";
import Avatar from "@/components/Avatar";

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
};

export default function AvatarPopup({ user, onClose, onChat, onInfo }: Props) {
  // Esc tutup; Android back tutup.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    function onBack(e: Event) {
      const ev = e as CustomEvent<{ handled: { v: boolean } }>;
      onClose();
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
      className="fixed inset-0 z-[60] bg-black/70 backdrop-blur-sm flex items-center justify-center p-6"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="bg-white rounded-2xl w-full max-w-xs overflow-hidden shadow-2xl"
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
          {user.profile_photo_url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={user.profile_photo_url}
              alt={user.name}
              className="w-56 h-56 rounded-full object-cover bg-slate-200"
              referrerPolicy="no-referrer"
            />
          ) : (
            <Avatar
              id={user.id}
              name={user.name}
              photoUrl={null}
              size={224}
            />
          )}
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
    </div>
  );
}
