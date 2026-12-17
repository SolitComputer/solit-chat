"use client";
import { useEffect, useRef, useState } from "react";
import { formatBytes } from "@/lib/format";

type Props = {
  url?: string | null;
  type?: string | null; // "image" | "file" | "video" | "gif" | "voice"
  name?: string | null;
  size?: number | null;
  duration?: number | null; // detik (voice)
  tone?: "out" | "in";
};

function fmtSeconds(n: number): string {
  const s = Math.max(0, Math.floor(n));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

function VoicePlayer({ url, duration, tone }: { url: string; duration?: number | null; tone: "out" | "in" }) {
  const [playing, setPlaying] = useState(false);
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState<number>(duration ?? 0);
  const [err, setErr] = useState<string | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  useEffect(() => {
    const a = audioRef.current;
    if (!a) return;
    setCur(0);
    setPlaying(false);
    setErr(null);
    // Reload tiap url berubah
    try {
      a.pause();
      a.currentTime = 0;
      a.load();
    } catch {
      /* noop */
    }
  }, [url]);

  const onTime = () => {
    const a = audioRef.current;
    if (a) setCur(a.currentTime);
  };
  const onLoaded = () => {
    const a = audioRef.current;
    if (a && Number.isFinite(a.duration) && a.duration > 0) setDur(a.duration);
  };
  const onEnd = () => {
    setPlaying(false);
    setCur(0);
  };
  const onError = () => {
    const a = audioRef.current;
    const code = a?.error?.code;
    // 4 = MEDIA_ERR_SRC_NOT_SUPPORTED — codec nggak didukung device
    setErr(code === 4 ? "Format audio tidak didukung device" : "Gagal memutar audio");
    setPlaying(false);
  };

  async function toggle() {
    const a = audioRef.current;
    if (!a) return;
    setErr(null);
    if (a.paused) {
      try {
        const p = a.play();
        if (p && typeof (p as Promise<void>).then === "function") {
          await p;
        }
        setPlaying(true);
      } catch (e: any) {
        setErr(e?.message || "Gagal memutar audio");
        setPlaying(false);
      }
    } else {
      a.pause();
      setPlaying(false);
    }
  }

  function seek(e: React.ChangeEvent<HTMLInputElement>) {
    const a = audioRef.current;
    if (!a) return;
    const v = Number(e.target.value);
    try {
      a.currentTime = v;
    } catch {
      /* noop — kadang throw sebelum metadata siap */
    }
    setCur(v);
  }

  const total = dur > 0 ? dur : Math.max(1, duration ?? 1);
  const accent = tone === "out" ? "#0e7490" : "#0e7490";

  return (
    <div className="flex items-center gap-2 min-w-[220px] max-w-[320px] px-1 py-1">
      {/* Real HTMLAudioElement — lebih reliabel di Android WebView */}
      <audio
        ref={audioRef}
        src={url}
        preload="metadata"
        onTimeUpdate={onTime}
        onLoadedMetadata={onLoaded}
        onDurationChange={onLoaded}
        onEnded={onEnd}
        onError={onError}
      />
      <button
        type="button"
        onClick={toggle}
        className="w-9 h-9 rounded-full bg-[#0891b2] text-white flex items-center justify-center hover:bg-[#0e7490] shrink-0"
        aria-label={playing ? "Jeda" : "Putar"}
      >
        {playing ? (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <rect x="6" y="5" width="4" height="14" rx="1" />
            <rect x="14" y="5" width="4" height="14" rx="1" />
          </svg>
        ) : (
          <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
            <path d="M8 5v14l11-7z" />
          </svg>
        )}
      </button>
      <div className="flex-1 min-w-0">
        <input
          type="range"
          min={0}
          max={total}
          step={0.1}
          value={Math.min(cur, total)}
          onChange={seek}
          className="w-full accent-[#0891b2]"
          style={{ accentColor: accent }}
        />
        <div className="flex items-center justify-between text-[10px] text-slate-500 mt-0.5">
          <span>{fmtSeconds(playing || cur > 0 ? cur : total)}</span>
          <span className="flex items-center gap-1">
            {err ? (
              <span className="text-red-600">{err}</span>
            ) : (
              <>
                <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
                  <path d="M12 14a3 3 0 003-3V5a3 3 0 10-6 0v6a3 3 0 003 3zm5-3a5 5 0 01-10 0H5a7 7 0 006 6.92V21h2v-3.08A7 7 0 0019 11h-2z" />
                </svg>
                VN
              </>
            )}
          </span>
        </div>
      </div>
    </div>
  );
}

export default function AttachmentView({ url, type, name, size, duration, tone = "in" }: Props) {
  const [big, setBig] = useState(false);
  if (!url) return null;

  if (type === "voice") {
    return <VoicePlayer url={url} duration={duration} tone={tone} />;
  }

  if (type === "image" || type === "gif") {
    return (
      <>
        <button
          type="button"
          onClick={() => setBig(true)}
          className="block overflow-hidden rounded-lg -mx-1 -mt-1 mb-1 ring-1 ring-black/10"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={url}
            alt={name ?? ""}
            className="max-h-72 w-auto max-w-full object-cover block bg-slate-100"
          />
        </button>
        {big && (
          <div
            className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
            onClick={() => setBig(false)}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={url} alt={name ?? ""} className="max-h-full max-w-full object-contain" />
          </div>
        )}
      </>
    );
  }

  if (type === "video") {
    return (
      <div className="-mx-1 -mt-1 mb-1 rounded-lg overflow-hidden ring-1 ring-black/10 bg-black">
        <video src={url} controls preload="metadata" className="max-h-72 w-auto max-w-full block" />
      </div>
    );
  }

  const cardBg = tone === "out" ? "bg-white/70" : "bg-slate-100";
  return (
    <a
      href={url}
      download={name ?? undefined}
      target="_blank"
      rel="noreferrer"
      className={`flex items-center gap-2 ${cardBg} rounded-lg px-2 py-2 hover:opacity-90`}
    >
      <div className="w-9 h-9 rounded bg-white flex items-center justify-center text-slate-500 shrink-0">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
          <polyline points="14 2 14 8 20 8" />
        </svg>
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-sm truncate">{name ?? "Lampiran"}</div>
        <div className="text-xs text-slate-500">{formatBytes(size)}</div>
      </div>
    </a>
  );
}
