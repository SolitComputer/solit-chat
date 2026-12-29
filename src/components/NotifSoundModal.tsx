"use client";
import { useEffect, useRef, useState } from "react";
import {
  NOTIF_SOUNDS,
  getNotifSound,
  setNotifSound,
  playNotifSound,
  getInChatSound,
  setInChatSound,
  playInChatWeb,
  type NotifSoundId,
} from "@/lib/notifSound";
import {
  NOTIF_VOLUME_LEVELS,
  getNativeTone,
  isNativeApp,
  nativeToneAvailable,
  playNativeTone,
  setNativeTone,
} from "@/lib/nativeNotif";

// Alasan nada tidak bunyi saat "Putar" di APK (HP yang menentukan, kita hormati).
const BLOCK_HINT: Record<string, string> = {
  vibrate: "HP sedang mode getar, jadi nada tidak berbunyi.",
  silent: "HP sedang mode senyap, jadi nada tidak berbunyi.",
  dnd: "Jangan Ganggu sedang aktif, jadi nada tidak berbunyi.",
  volume0: "Volume notifikasi HP sedang 0. Naikkan volume notifikasi untuk mendengar nada.",
  error: "Gagal memutar nada.",
};

export default function NotifSoundModal({ onClose }: { onClose: () => void }) {
  const [sel, setSel] = useState<NotifSoundId>(getNotifSound());
  const ctxRef = useRef<AudioContext | null>(null);
  // APK baru: nada & volume disimpan di APK & dipakai notifikasi HP.
  const [native] = useState(() => nativeToneAvailable());
  // APK lama: pilihan cuma tersimpan di app, belum berlaku di notifikasi HP.
  const [oldApk] = useState(() => isNativeApp() && !nativeToneAvailable());
  const [level, setLevel] = useState<number>(100);
  const [hint, setHint] = useState<string | null>(null);
  // Suara kecil saat pesan masuk di chat yang sedang dibuka (per perangkat).
  const [inChat, setInChat] = useState<boolean>(() => getInChatSound());

  useEffect(() => {
    if (!native) return;
    let alive = true;
    void getNativeTone().then((t) => {
      if (!alive || !t) return;
      if (NOTIF_SOUNDS.some((s) => s.id === t.tone)) setSel(t.tone as NotifSoundId);
      setLevel(t.level);
    });
    return () => {
      alive = false;
    };
  }, [native]);

  async function preview(id: NotifSoundId, lvl: number = level) {
    if (id === "none") {
      setHint(null);
      return;
    }
    if (native) {
      const reason = await playNativeTone(id, lvl);
      setHint(reason ? BLOCK_HINT[reason] ?? null : null);
      return;
    }
    try {
      const AC = window.AudioContext || (window as any).webkitAudioContext;
      if (!AC) return;
      if (!ctxRef.current) ctxRef.current = new AC();
      const ctx = ctxRef.current;
      if (ctx.state === "suspended") ctx.resume().catch(() => {});
      playNotifSound(ctx, id);
    } catch {
      /* noop */
    }
  }

  function choose(id: NotifSoundId) {
    setSel(id);
    setNotifSound(id);
    if (native) void setNativeTone(id, level);
    void preview(id);
  }

  async function toggleInChat() {
    const on = !inChat;
    setInChat(on);
    setInChatSound(on);
    if (!on) return;
    // Contoh bunyinya sekali saat diaktifkan.
    if (native) {
      const reason = await playNativeTone("chatin", level);
      setHint(reason ? BLOCK_HINT[reason] ?? null : null);
    } else if (!oldApk) {
      try {
        const AC = window.AudioContext || (window as any).webkitAudioContext;
        if (!AC) return;
        if (!ctxRef.current) ctxRef.current = new AC();
        if (ctxRef.current.state === "suspended") ctxRef.current.resume().catch(() => {});
        playInChatWeb(ctxRef.current);
      } catch {
        /* noop */
      }
    }
  }

  function changeLevel(idx: number) {
    const lvl = NOTIF_VOLUME_LEVELS[Math.max(0, Math.min(NOTIF_VOLUME_LEVELS.length - 1, idx))];
    setLevel(lvl);
    void setNativeTone(sel, lvl);
    void preview(sel, lvl);
  }

  const levelIdx = Math.max(0, NOTIF_VOLUME_LEVELS.indexOf(level as (typeof NOTIF_VOLUME_LEVELS)[number]));

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl w-full max-w-sm overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0f172a] text-white px-4 py-3 flex items-center justify-between">
          <div className="font-medium">Nada Notifikasi</div>
          <button type="button" onClick={onClose} className="text-white/90 hover:text-white">
            ✕
          </button>
        </div>
        <div className="py-1 max-h-[70vh] overflow-y-auto">
          {NOTIF_SOUNDS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => choose(s.id)}
              className="w-full flex items-center gap-3 px-4 py-3 text-left hover:bg-slate-50"
            >
              <span
                className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 ${
                  sel === s.id ? "border-[#0e7490]" : "border-slate-300"
                }`}
              >
                {sel === s.id && <span className="w-2.5 h-2.5 rounded-full bg-[#0e7490]" />}
              </span>
              <span className="flex-1 text-sm text-slate-800">{s.label}</span>
              {s.id !== "none" && (
                <span className="text-xs text-[#0e7490] font-medium">Putar</span>
              )}
            </button>
          ))}
        </div>

        {/* Suara dalam chat — semua perangkat. */}
        <div className="px-4 py-3 border-t flex items-center gap-3">
          <div className="flex-1 min-w-0">
            <div className="text-sm font-medium text-slate-800">Suara dalam chat</div>
            <div className="text-[11px] leading-snug text-slate-500">
              Bunyi pelan saat ada pesan masuk di chat yang sedang dibuka.
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={inChat}
            aria-label="Suara dalam chat"
            onClick={() => void toggleInChat()}
            className={`relative w-11 h-6 rounded-full shrink-0 transition-colors ${
              inChat ? "bg-[#0e7490]" : "bg-[color:var(--border-default)]"
            }`}
          >
            <span
              className={`absolute top-0.5 left-0.5 w-5 h-5 rounded-full bg-white shadow transition-transform ${
                inChat ? "translate-x-5" : "translate-x-0"
              }`}
            />
          </button>
        </div>

        {/* Volume — cuma di APK (Android: relatif ke volume notifikasi HP). */}
        {native && (
          <div className="px-4 pt-3 pb-2 border-t">
            <div className="flex items-center justify-between">
              <span className="text-sm font-medium text-slate-800">Volume nada</span>
              <span className="text-xs tabular-nums text-slate-500">{level}%</span>
            </div>
            <div className="flex items-center gap-3 mt-2">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-slate-400 shrink-0" aria-hidden="true">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
              </svg>
              <input
                type="range"
                min={0}
                max={NOTIF_VOLUME_LEVELS.length - 1}
                step={1}
                value={levelIdx}
                onChange={(e) => changeLevel(Number(e.target.value))}
                disabled={sel === "none"}
                aria-label="Volume nada notifikasi"
                className="flex-1 accent-[#0e7490] disabled:opacity-40"
              />
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-slate-400 shrink-0" aria-hidden="true">
                <polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" />
                <path d="M15.54 8.46a5 5 0 010 7.07" />
                <path d="M19.07 4.93a10 10 0 010 14.14" />
              </svg>
            </div>
            <p className="mt-1.5 text-[11px] leading-snug text-slate-500">
              Mengikuti volume notifikasi HP: 100% = sama dengan volume notifikasi HP.
            </p>
          </div>
        )}

        {(hint || oldApk) && (
          <div className="px-4 pb-2 pt-1">
            {hint && <p className="text-xs text-slate-600">{hint}</p>}
            {oldApk && (
              <p className="text-xs text-slate-600">
                Perbarui aplikasi Solit Chat agar nada ini juga berlaku di notifikasi HP.
              </p>
            )}
          </div>
        )}

        <div className="px-4 py-3 border-t text-right">
          <button
            type="button"
            onClick={onClose}
            className="px-4 py-1.5 text-sm rounded-md bg-[#0e7490] text-white"
          >
            Selesai
          </button>
        </div>
      </div>
    </div>
  );
}
