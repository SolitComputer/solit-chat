"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { toast } from "sonner";
import { formatBytes } from "@/lib/format";
import { downloadFileSmart, attachmentTypeLabel } from "@/lib/downloadClient";
import { ContactCard, LocationCard } from "@/components/ShareCards";
import ZoomableImage from "@/components/ZoomableImage";

type Props = {
  url?: string | null;
  type?: string | null; // "image" | "file" | "video" | "gif" | "voice"
  name?: string | null;
  size?: number | null;
  duration?: number | null; // detik (voice)
  tone?: "out" | "in";
  caption?: string | null; // teks pesan → ditampilkan di preview foto (poin 22)
  senderName?: string | null; // nama pengirim → header lightbox gaya WA
  sentAt?: string | null; // waktu kirim (ISO) → header lightbox gaya WA
  onForward?: () => void; // teruskan foto dari preview (poin 22)
  onSendReply?: (text: string) => void | Promise<void>; // balas foto dari dalam lightbox (ala WA)
  bleed?: boolean; // true → media full-bleed tanpa bingkai bubble (ala WA)
};

// Deteksi media berdasarkan type field (string pendek "image"/"gif"/"video",
// atau MIME lengkap "image/jpeg") DAN ekstensi file. Ini bikin foto/video lama
// yang tersimpan dengan attachment_type nyeleneh (null/MIME) tetep kedeteksi
// sebagai gambar/video, bukan jatuh ke fallback link download.
const IMAGE_EXT_RE = /\.(jpe?g|png|webp|heic|heif|bmp|avif|svg|tiff?)$/i;
const GIF_EXT_RE = /\.gif$/i;
const VIDEO_EXT_RE = /\.(mp4|mov|m4v|webm|mkv|avi|3gp|3g2)$/i;

function isImageLike(type?: string | null, name?: string | null): boolean {
  if (type === "image" || type === "gif") return true;
  if (typeof type === "string" && type.toLowerCase().startsWith("image/")) return true;
  if (name && (IMAGE_EXT_RE.test(name) || GIF_EXT_RE.test(name))) return true;
  return false;
}
function isVideoLike(type?: string | null, name?: string | null): boolean {
  if (type === "video") return true;
  if (typeof type === "string" && type.toLowerCase().startsWith("video/")) return true;
  if (name && VIDEO_EXT_RE.test(name)) return true;
  return false;
}

// --- Download progress state & button ---

type DlState = "idle" | "downloading" | "done" | "error";

function useDownload(attachType?: string | null, attachName?: string | null) {
  const [state, setState] = useState<DlState>("idle");
  const [percent, setPercent] = useState(0);
  const abortRef = useRef<AbortController | null>(null);

  const start = useCallback(
    (url: string, filename: string) => {
      if (state === "downloading") return;
      const ctrl = new AbortController();
      abortRef.current = ctrl;
      setState("downloading");
      setPercent(0);

      const proxyUrl = `/api/download?url=${encodeURIComponent(url)}&name=${encodeURIComponent(filename)}`;

      downloadFileSmart(
        proxyUrl,
        filename,
        (p) => setPercent(p.percent),
        ctrl.signal
      )
        .then(() => {
          setState("done");
          setPercent(100);
          const label = attachmentTypeLabel(attachType, attachName);
          toast.success(`${label} sudah terdownload`);
        })
        .catch((err: Error) => {
          if (err.name === "AbortError") {
            setState("idle");
            setPercent(0);
            return;
          }
          setState("error");
          toast.error("Gagal download — coba lagi");
        })
        .finally(() => {
          abortRef.current = null;
        });
    },
    [state, attachType, attachName]
  );

  const cancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
  }, []);

  const retry = start;

  return { state, percent, start, cancel, retry };
}

function DownloadButton({
  url,
  filename,
  attachType,
  attachName,
  className,
  size = 36,
  iconSize = 18,
}: {
  url: string;
  filename: string;
  attachType?: string | null;
  attachName?: string | null;
  className?: string;
  size?: number;
  iconSize?: number;
}) {
  const { state, percent, start, cancel } = useDownload(attachType, attachName);

  const r = (size - 4) / 2;
  const circ = 2 * Math.PI * r;
  const offset = circ * (1 - percent / 100);

  if (state === "done") {
    return (
      <span
        className={`inline-flex items-center justify-center text-emerald-600 ${className ?? ""}`}
        style={{ width: size, height: size }}
        title="Sudah terdownload"
      >
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      </span>
    );
  }

  if (state === "downloading") {
    return (
      <button
        type="button"
        onClick={cancel}
        className={`relative inline-flex items-center justify-center hover:opacity-80 ${className ?? ""}`}
        style={{ width: size, height: size }}
        title="Batalkan download"
        aria-label="Batalkan download"
      >
        <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} className="absolute inset-0" style={{ transform: "rotate(-90deg)" }}>
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="currentColor" strokeWidth="2.5" opacity={0.15} />
          <circle cx={size / 2} cy={size / 2} r={r} fill="none" stroke="#0891b2" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={offset} style={{ transition: "stroke-dashoffset 150ms linear" }} />
        </svg>
        <span className="text-[10px] font-semibold text-cyan-700 tabular-nums">{percent}%</span>
      </button>
    );
  }

  if (state === "error") {
    return (
      <button
        type="button"
        onClick={() => start(url, filename)}
        className={`inline-flex items-center justify-center text-red-500 hover:text-red-600 ${className ?? ""}`}
        style={{ width: size, height: size }}
        title="Gagal — tap untuk coba lagi"
        aria-label="Coba download lagi"
      >
        <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="23 4 23 10 17 10" />
          <path d="M20.49 15a9 9 0 11-2.12-9.36L23 10" />
        </svg>
      </button>
    );
  }

  // idle
  return (
    <button
      type="button"
      onClick={() => start(url, filename)}
      className={`inline-flex items-center justify-center text-slate-500 hover:text-cyan-700 ${className ?? ""}`}
      style={{ width: size, height: size }}
      title="Download"
      aria-label="Download"
    >
      <svg width={iconSize} height={iconSize} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" y1="15" x2="12" y2="3" />
      </svg>
    </button>
  );
}

// Lightbox download button — putih, untuk pakai di atas background gelap
function LightboxDownloadButton({
  url,
  filename,
  attachType,
  attachName,
}: {
  url: string;
  filename: string;
  attachType?: string | null;
  attachName?: string | null;
}) {
  const { state, percent, start, cancel } = useDownload(attachType, attachName);

  if (state === "done") {
    return (
      <span className="w-10 h-10 rounded-full flex items-center justify-center text-emerald-400" title="Sudah terdownload">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="20 6 9 17 4 12" />
        </svg>
      </span>
    );
  }

  if (state === "downloading") {
    const sz = 40;
    const r = (sz - 4) / 2;
    const circ = 2 * Math.PI * r;
    const offset = circ * (1 - percent / 100);
    return (
      <button type="button" onClick={cancel} className="relative w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center" title="Batalkan download" aria-label="Batalkan download">
        <svg width={sz} height={sz} viewBox={`0 0 ${sz} ${sz}`} className="absolute inset-0" style={{ transform: "rotate(-90deg)" }}>
          <circle cx={sz / 2} cy={sz / 2} r={r} fill="none" stroke="white" strokeWidth="2.5" opacity={0.2} />
          <circle cx={sz / 2} cy={sz / 2} r={r} fill="none" stroke="white" strokeWidth="2.5" strokeLinecap="round" strokeDasharray={circ} strokeDashoffset={offset} style={{ transition: "stroke-dashoffset 150ms linear" }} />
        </svg>
        <span className="text-[10px] font-semibold text-white tabular-nums">{percent}%</span>
      </button>
    );
  }

  if (state === "error") {
    return (
      <button type="button" onClick={() => start(url, filename)} className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center text-red-400" title="Gagal — tap untuk coba lagi" aria-label="Coba download lagi">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="23 4 23 10 17 10" />
          <path d="M20.49 15a9 9 0 11-2.12-9.36L23 10" />
        </svg>
      </button>
    );
  }

  return (
    <button type="button" onClick={() => start(url, filename)} className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center text-white shrink-0" title="Download" aria-label="Download">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
        <polyline points="7 10 12 15 17 10" />
        <line x1="12" y1="15" x2="12" y2="3" />
      </svg>
    </button>
  );
}

function fmtSeconds(n: number): string {
  const s = Math.max(0, Math.floor(n));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${m}:${String(r).padStart(2, "0")}`;
}

// Waktu kirim gaya WhatsApp untuk header lightbox foto:
// "Hari ini 14.39", "Kemarin 07.47", atau "18/12/2026 14.39".
function fmtWhen(iso?: string | null): string {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const now = new Date();
  const time = `${String(d.getHours()).padStart(2, "0")}.${String(d.getMinutes()).padStart(2, "0")}`;
  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate();
  const yst = new Date(now);
  yst.setDate(now.getDate() - 1);
  if (sameDay(d, now)) return `Hari ini ${time}`;
  if (sameDay(d, yst)) return `Kemarin ${time}`;
  return `${String(d.getDate()).padStart(2, "0")}/${String(d.getMonth() + 1).padStart(2, "0")}/${d.getFullYear()} ${time}`;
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

// Pesan kamera (video note) bulat ala WhatsApp — bubble kecil = thumbnail,
// tap → overlay ZOOM besar yang langsung play + suara + ring progress hijau.
function VideoNotePlayer({
  url,
  duration,
}: {
  url: string;
  duration?: number | null;
}) {
  const [big, setBig] = useState(false);
  const [dur, setDur] = useState<number>(duration ?? 0);
  const thumbRef = useRef<HTMLVideoElement | null>(null);

  const onThumbLoaded = () => {
    const v = thumbRef.current;
    if (v && Number.isFinite(v.duration) && v.duration > 0) setDur(v.duration);
  };
  const total = dur > 0 ? dur : Math.max(1, duration ?? 1);

  return (
    <>
      <div className="flex items-center justify-center">
        <button
          type="button"
          onClick={() => setBig(true)}
          className="relative block overflow-hidden bg-black shadow-[var(--sh-md)]"
          style={{ width: 200, height: 200, borderRadius: "50%" }}
          aria-label="Putar pesan kamera"
        >
          <video
            ref={thumbRef}
            src={url}
            muted
            playsInline
            preload="metadata"
            onLoadedMetadata={onThumbLoaded}
            onDurationChange={onThumbLoaded}
            className="w-full h-full object-cover pointer-events-none"
          />
          <span className="absolute inset-0 flex items-center justify-center">
            <span className="w-14 h-14 rounded-full bg-black/55 flex items-center justify-center">
              <svg width="26" height="26" viewBox="0 0 24 24" fill="white"><path d="M8 5v14l11-7z" /></svg>
            </span>
          </span>
          <span className="absolute bottom-2 left-1/2 -translate-x-1/2 bg-black/55 text-white text-[11px] px-2 py-0.5 rounded-full flex items-center gap-1 tabular-nums">
            <svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
              <path d="M17 10.5V7a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h12a1 1 0 001-1v-3.5l4 4v-11l-4 4z" />
            </svg>
            {fmtSeconds(total)}
          </span>
        </button>
      </div>
      {big && <VideoNoteZoom url={url} onClose={() => setBig(false)} />}
    </>
  );
}

// Overlay zoom pesan kamera — portal fullscreen, auto-play + suara, lingkaran
// besar + ring progress hijau (ala WA). Tap backdrop / X buat tutup.
function VideoNoteZoom({ url, onClose }: { url: string; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [cur, setCur] = useState(0);
  const [dur, setDur] = useState(0);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    videoRef.current?.play().catch(() => { /* autoplay bisa ditolak — tap buat play */ });
  }, []);
  useEffect(() => {
    function onKey(e: KeyboardEvent) { if (e.key === "Escape") onClose(); }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  if (typeof document === "undefined") return null;

  const SIZE = 300;
  const R = SIZE / 2 - 6;
  const CIRC = 2 * Math.PI * R;
  const total = dur > 0 ? dur : 1;
  const progress = Math.min(1, cur / total);

  const node = (
    <div className="fixed inset-0 z-[9999] bg-black/92 flex items-center justify-center" onClick={onClose}>
      <button
        type="button"
        onClick={onClose}
        className="absolute top-3 right-3 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
        aria-label="Tutup"
      >
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>
      </button>
      <div className="relative" style={{ width: SIZE, height: SIZE }} onClick={(e) => e.stopPropagation()}>
        <div className="absolute inset-[6px] rounded-full overflow-hidden bg-black">
          <video
            ref={videoRef}
            src={url}
            playsInline
            autoPlay
            onTimeUpdate={() => { const v = videoRef.current; if (v) setCur(v.currentTime); }}
            onLoadedMetadata={() => { const v = videoRef.current; if (v && Number.isFinite(v.duration)) setDur(v.duration); }}
            onEnded={onClose}
            onError={() => setErr("Format video tidak didukung device")}
            onClick={(e) => { e.stopPropagation(); const v = videoRef.current; if (!v) return; if (v.paused) v.play().catch(() => {}); else v.pause(); }}
            className="w-full h-full object-cover"
          />
          {err && <div className="absolute inset-0 flex items-center justify-center text-center px-6 text-sm text-white/80">{err}</div>}
        </div>
        <svg className="absolute inset-0" width={SIZE} height={SIZE} viewBox={`0 0 ${SIZE} ${SIZE}`} style={{ transform: "rotate(-90deg)" }} aria-hidden>
          <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke="rgba(255,255,255,0.15)" strokeWidth={5} />
          <circle cx={SIZE / 2} cy={SIZE / 2} r={R} fill="none" stroke="#22c55e" strokeWidth={5} strokeLinecap="round" strokeDasharray={CIRC} strokeDashoffset={CIRC * (1 - progress)} style={{ transition: "stroke-dashoffset 150ms linear" }} />
        </svg>
      </div>
    </div>
  );

  return createPortal(node, document.body);
}

// Gambar chat: reserve ruang + fade-in + lazy/async decode biar scroll gak
// nyendat pas lewat foto & bubble gak "loncat" pas foto baru kelar dimuat.
// Rasio tiap foto di-cache per-URL (level modul) — sekali kebaca, buka chat
// lagi ruangnya langsung pas tanpa loncat.
const imgRatioCache = new Map<string, number>(); // url → width/height

function ChatImage({
  url,
  name,
  bleed,
  onOpen,
}: {
  url: string;
  name?: string | null;
  bleed?: boolean;
  onOpen: () => void;
}) {
  const [ratio, setRatio] = useState<number | null>(() => imgRatioCache.get(url) ?? null);
  const [loaded, setLoaded] = useState(false);

  return (
    <button
      type="button"
      onClick={onOpen}
      className={`block overflow-hidden ring-1 ring-black/10 bg-[color:var(--surface-sunken)] ${bleed ? "rounded-2xl" : "rounded-lg -mx-1 -mt-1 mb-1"}`}
      style={
        ratio
          ? {
              aspectRatio: String(ratio),
              // width 100% = foto fill bubble → bubble auto-shrink ngepasin foto (ala WA).
              // minWidth: portrait biar nggak kesempitan. maxWidth/Height: cap biar
              // landscape nggak kelebaran & portrait nggak ketinggian di desktop.
              width: "100%",
              minWidth: "14rem",
              maxWidth: "26rem",
              maxHeight: "24rem",
            }
          : undefined
      }
    >
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={url}
        alt={name ?? ""}
        loading="lazy"
        decoding="async"
        onLoad={(e) => {
          const img = e.currentTarget;
          if (img.naturalWidth > 0 && img.naturalHeight > 0) {
            const r = img.naturalWidth / img.naturalHeight;
            imgRatioCache.set(url, r);
            if (ratio === null) setRatio(r);
          }
          setLoaded(true);
        }}
        className={
          ratio
            ? "w-full h-full object-cover block transition-opacity duration-200"
            : "max-h-72 w-auto max-w-full object-cover block transition-opacity duration-200"
        }
        style={{ opacity: loaded ? 1 : 0 }}
      />
    </button>
  );
}

// Video di bubble ala WhatsApp: cuma thumbnail + ikon play + durasi. Video
// TIDAK diputar di bubble — tap → viewer layar penuh (Lightbox kind="video").
// preload="metadata" + fragment #t=0.1 → browser cuma ambil metadata & sedikit
// data buat 1 frame thumbnail (bukan file utuh), biar chat tetap ringan di
// jaringan luar kantor.
function ChatVideoThumb({
  url,
  duration,
  onOpen,
}: {
  url: string;
  duration?: number | null;
  onOpen: () => void;
}) {
  const [dur, setDur] = useState<number>(duration ?? 0);
  const [ready, setReady] = useState(false);
  const [err, setErr] = useState(false);
  const thumbSrc = url.includes("#") ? url : `${url}#t=0.1`;

  return (
    <button
      type="button"
      onClick={onOpen}
      className="relative block"
      style={{ minWidth: "12rem", minHeight: "8rem" }}
      aria-label="Putar video"
    >
      {!err && (
        <video
          src={thumbSrc}
          muted
          playsInline
          preload="metadata"
          disablePictureInPicture
          tabIndex={-1}
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (Number.isFinite(v.duration) && v.duration > 0) setDur(v.duration);
          }}
          onLoadedData={() => setReady(true)}
          onError={() => setErr(true)}
          className={`max-h-72 w-auto max-w-full block pointer-events-none transition-opacity duration-200 ${ready ? "opacity-100" : "opacity-0"}`}
        />
      )}
      {/* Ikon play di tengah */}
      <span className="absolute inset-0 flex items-center justify-center pointer-events-none">
        <span className="w-12 h-12 rounded-full bg-black/50 flex items-center justify-center">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="white" aria-hidden>
            <path d="M8 5v14l11-7z" />
          </svg>
        </span>
      </span>
      {/* Durasi (kiri bawah) */}
      {dur > 0 && (
        <span className="absolute bottom-1.5 left-2 flex items-center gap-1 px-1.5 py-0.5 rounded-full bg-black/45 text-white text-[11px] tabular-nums pointer-events-none">
          <svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" aria-hidden>
            <path d="M17 10.5V7a1 1 0 00-1-1H4a1 1 0 00-1 1v10a1 1 0 001 1h12a1 1 0 001-1v-3.5l4 4v-11l-4 4z" />
          </svg>
          {fmtSeconds(dur)}
        </span>
      )}
    </button>
  );
}

// Item album yang udah di-sign (dari msg.attachments_signed).
type AlbumGridItem = {
  url?: string | null;
  type?: string | null;
  name?: string | null;
  caption?: string | null;
};

// BATCH ALBUM: 1 sel thumbnail di grid — punya state loading (shimmer) &
// gagal-muat, biar nggak pernah kotak putih polos lagi.
function AlbumThumb({ url, name, isVideo }: { url?: string | null; name?: string | null; isVideo: boolean }) {
  const [loaded, setLoaded] = useState(false);
  const [err, setErr] = useState(false);
  const hasUrl = !!url;

  // DIAGNOSA: url kosong = server balikin attachments_signed[].url null
  // (signing meleset). Penanda beda (kuning) dari "Gagal muat" (url ada tapi 404).
  if (!hasUrl) {
    return (
      <span className="absolute inset-0 bg-amber-50 flex flex-col items-center justify-center gap-1 text-amber-600">
        <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
          <rect x="3" y="3" width="18" height="18" rx="2" />
          <line x1="3" y1="3" x2="21" y2="21" />
        </svg>
        <span className="text-[10px] font-medium">URL kosong</span>
      </span>
    );
  }

  return (
    <>
      {/* Lagi loading → shimmer + ikon foto */}
      {!loaded && !err && (
        <span className="absolute inset-0 animate-pulse bg-slate-200 flex items-center justify-center">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" className="text-slate-400">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <circle cx="8.5" cy="8.5" r="1.5" />
            <path d="M21 15l-5-5L5 21" />
          </svg>
        </span>
      )}
      {/* Gagal muat (url ada tapi error) */}
      {hasUrl && err && (
        <span className="absolute inset-0 bg-slate-100 flex flex-col items-center justify-center gap-1 text-slate-400">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
            <rect x="3" y="3" width="18" height="18" rx="2" />
            <path d="M21 15l-5-5L5 21" />
            <line x1="3" y1="3" x2="21" y2="21" />
          </svg>
          <span className="text-[10px]">Gagal muat</span>
        </span>
      )}
      {/* Media asli — fade-in pas kelar */}
      {hasUrl && !err && (
        isVideo ? (
          <video
            src={url!}
            muted
            preload="metadata"
            onLoadedData={() => setLoaded(true)}
            onError={() => setErr(true)}
            className={`w-full h-full object-cover transition-opacity duration-200 ${loaded ? "opacity-100" : "opacity-0"}`}
          />
        ) : (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={url!}
            alt={name ?? ""}
            loading="lazy"
            decoding="async"
            onLoad={() => setLoaded(true)}
            onError={() => setErr(true)}
            className={`w-full h-full object-cover transition-opacity duration-200 ${loaded ? "opacity-100" : "opacity-0"}`}
          />
        )
      )}
      {/* Badge play buat video */}
      {isVideo && hasUrl && !err && (
        <span className="absolute inset-0 flex items-center justify-center bg-black/25 pointer-events-none">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="white"><path d="M8 5v14l11-7z" /></svg>
        </span>
      )}
    </>
  );
}

// BATCH ALBUM: viewer foto album fullscreen yang BISA DI-SWIPE kiri/kanan
// (ala WhatsApp). Semua foto di-render dalam 1 track horizontal; geser jari →
// ikut gerak + snap ke foto berikut/sebelumnya. Panah = buat desktop.
function AlbumLightbox({
  items,
  startIndex,
  senderName,
  sentAt,
  onSendReply,
  onClose,
}: {
  items: AlbumGridItem[];
  startIndex: number;
  senderName?: string | null;
  sentAt?: string | null;
  onSendReply?: (text: string) => void | Promise<void>;
  onClose: () => void;
}) {
  const [idx, setIdx] = useState(startIndex);
  const [dragX, setDragX] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  const startXRef = useRef(0);
  const startYRef = useRef(0);
  const startTRef = useRef(0);
  const lockRef = useRef<null | "x" | "y">(null);
  const widthRef = useRef(1);
  const boxRef = useRef<HTMLDivElement>(null);
  // Foto aktif lagi ter-zoom → swipe antar foto dikunci (geser = pan foto).
  const zoomedRef = useRef(false);
  const onActiveZoom = useCallback((z: boolean) => {
    zoomedRef.current = z;
  }, []);
  useEffect(() => {
    zoomedRef.current = false; // pindah foto → foto lama di-reset ke 1x
  }, [idx]);

  const count = items.length;
  const current = items[idx];

  // Esc + panah keyboard (desktop).
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") setIdx((i) => Math.max(0, i - 1));
      else if (e.key === "ArrowRight") setIdx((i) => Math.min(count - 1, i + 1));
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, count]);

  // Tombol back Android → tutup viewer.
  useEffect(() => {
    function onBack(e: Event) {
      const ev = e as CustomEvent<{ handled: { v: boolean } }>;
      onClose();
      ev.detail.handled.v = true;
    }
    window.addEventListener("app:back", onBack as EventListener);
    return () => window.removeEventListener("app:back", onBack as EventListener);
  }, [onClose]);

  function onTouchStart(e: React.TouchEvent) {
    const t = e.touches[0];
    startXRef.current = t.clientX;
    startYRef.current = t.clientY;
    startTRef.current = Date.now();
    // Ter-zoom / 2 jari (pinch) → gesture ini milik foto, bukan swipe album.
    lockRef.current = zoomedRef.current || e.touches.length > 1 ? "y" : null;
    widthRef.current = boxRef.current?.clientWidth || window.innerWidth || 1;
    setDragging(true);
  }
  function onTouchMove(e: React.TouchEvent) {
    if (e.touches.length > 1 || zoomedRef.current) {
      if (lockRef.current === "x") setDragX(0);
      lockRef.current = "y";
      return;
    }
    const t = e.touches[0];
    const dx = t.clientX - startXRef.current;
    const dy = t.clientY - startYRef.current;
    if (lockRef.current === null && (Math.abs(dx) > 8 || Math.abs(dy) > 8)) {
      lockRef.current = Math.abs(dx) > Math.abs(dy) ? "x" : "y";
    }
    if (lockRef.current !== "x") return;
    // Rubber-band di ujung (foto pertama/terakhir).
    let d = dx;
    if ((idx === 0 && d > 0) || (idx === count - 1 && d < 0)) d = d * 0.35;
    setDragX(d);
  }
  function onTouchEnd() {
    const w = widthRef.current || 1;
    const dt = Date.now() - startTRef.current;
    const velocity = dragX / Math.max(1, dt); // px/ms
    const threshold = w * 0.2;
    let next = idx;
    if (lockRef.current === "x") {
      if ((dragX < -threshold || velocity < -0.4) && idx < count - 1) next = idx + 1;
      else if ((dragX > threshold || velocity > 0.4) && idx > 0) next = idx - 1;
    }
    setIdx(next);
    setDragX(0);
    setDragging(false);
    lockRef.current = null;
  }

  async function handleSendReply() {
    const txt = replyText.trim();
    if (!txt || !onSendReply) return;
    setSendingReply(true);
    try {
      await onSendReply(txt);
      setReplyText("");
    } catch {
      /* noop — teks dibiarin biar bisa coba lagi */
    } finally {
      setSendingReply(false);
    }
  }

  if (typeof document === "undefined") return null;

  const node = (
    <div
      className="fixed inset-0 z-[9999] bg-black flex flex-col"
      onClick={onClose}
      // Portal tetap nge-bubble event React ke MessageBubble → stop di sini biar
      // geser/zoom di viewer nggak memicu tekan-lama / swipe-reply bubble di belakang.
      onTouchStart={(e) => e.stopPropagation()}
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
    >
      {/* Top bar */}
      <div className="flex items-center gap-1 px-2 py-2 text-white bg-black/30" onClick={(e) => e.stopPropagation()}>
        <button type="button" onClick={onClose} className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0" aria-label="Kembali" title="Kembali">
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="19" y1="12" x2="5" y2="12" /><polyline points="12 19 5 12 12 5" /></svg>
        </button>
        <div className="flex-1 min-w-0 leading-tight">
          <div className="text-sm font-semibold truncate">{senderName || "Foto"}</div>
          <div className="text-[11px] text-white/70 truncate">
            {idx + 1} dari {count}{fmtWhen(sentAt) ? ` · ${fmtWhen(sentAt)}` : ""}
          </div>
        </div>
        <LightboxDownloadButton url={current?.url ?? ""} filename={current?.name ?? "foto"} attachType={current?.type} attachName={current?.name} />
      </div>

      {/* Track foto — swipe kiri/kanan */}
      <div
        ref={boxRef}
        className="flex-1 overflow-hidden relative"
        style={{ touchAction: "pan-y" }}
        onClick={(e) => e.stopPropagation()}
        onTouchStart={onTouchStart}
        onTouchMove={onTouchMove}
        onTouchEnd={onTouchEnd}
        onTouchCancel={onTouchEnd}
      >
        <div
          className="flex h-full"
          style={{
            width: `${count * 100}%`,
            transform: `translateX(calc(${(-idx * 100) / count}% + ${dragX}px))`,
            transition: dragging ? "none" : "transform 260ms cubic-bezier(0.22,0.61,0.36,1)",
          }}
        >
          {items.map((it, i) => {
            const url = it.url ?? "";
            const isVideo = it.type === "video";
            return (
              <div key={`${url}-${i}`} className="h-full flex items-center justify-center" style={{ width: `${100 / count}%` }}>
                {isVideo ? (
                  <video src={url} controls playsInline preload="metadata" className="max-h-full max-w-full object-contain" />
                ) : (
                  <ZoomableImage
                    src={url}
                    alt={it.name ?? ""}
                    active={i === idx}
                    onZoomChange={i === idx ? onActiveZoom : undefined}
                  />
                )}
              </div>
            );
          })}
        </div>

        {/* Panah (desktop) */}
        {idx > 0 && (
          <button type="button" onClick={(e) => { e.stopPropagation(); setIdx((i) => Math.max(0, i - 1)); }}
            className="hidden md:flex absolute left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white items-center justify-center" aria-label="Sebelumnya">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
          </button>
        )}
        {idx < count - 1 && (
          <button type="button" onClick={(e) => { e.stopPropagation(); setIdx((i) => Math.min(count - 1, i + 1)); }}
            className="hidden md:flex absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white items-center justify-center" aria-label="Berikutnya">
            <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
          </button>
        )}
      </div>

      {/* Caption foto aktif */}
      {current?.caption && current.caption.trim() && (
        <div className="px-4 py-3 text-white text-sm bg-black/40 whitespace-pre-wrap break-words max-h-32 overflow-y-auto" onClick={(e) => e.stopPropagation()}>
          {current.caption}
        </div>
      )}

      {/* Dot indikator */}
      {count > 1 && (
        <div className="flex items-center justify-center gap-1.5 py-2 bg-black/20" onClick={(e) => e.stopPropagation()}>
          {items.map((_, i) => (
            <span key={i} className={`h-1.5 rounded-full transition-all ${i === idx ? "w-4 bg-white" : "w-1.5 bg-white/40"}`} />
          ))}
        </div>
      )}

      {/* Bar balas */}
      {onSendReply && (
        <div className="px-3 py-2 bg-black/40" style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }} onClick={(e) => e.stopPropagation()}>
          <form onSubmit={(e) => { e.preventDefault(); handleSendReply(); }} className="flex items-center gap-2">
            <input value={replyText} onChange={(e) => setReplyText(e.target.value)} placeholder="Balas" className="flex-1 min-w-0 bg-white/15 text-white placeholder-white/50 rounded-full px-4 py-2.5 text-sm outline-none focus:bg-white/20" />
            <button type="submit" disabled={!replyText.trim() || sendingReply} className="w-10 h-10 shrink-0 rounded-full bg-[#0891b2] text-white flex items-center justify-center disabled:opacity-40" aria-label="Kirim balasan" title="Kirim">
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="22" y1="2" x2="11" y2="13" /><polygon points="22 2 15 22 11 13 2 9 22 2" /></svg>
            </button>
          </form>
        </div>
      )}
    </div>
  );

  return createPortal(node, document.body);
}

// BATCH ALBUM: grid foto ala WhatsApp (banyak foto dalam 1 pesan).
// Tap foto mana pun → buka AlbumLightbox (bisa di-swipe antar foto).
export function AlbumGrid({
  items,
  senderName,
  sentAt,
  bleed,
  onSendReply,
}: {
  items: AlbumGridItem[];
  senderName?: string | null;
  sentAt?: string | null;
  bleed?: boolean;
  onSendReply?: (text: string) => void | Promise<void>;
}) {
  const [openIdx, setOpenIdx] = useState<number | null>(null);

  const shown = items.slice(0, 4);
  const extra = items.length - shown.length;
  const n = shown.length;

  return (
    <>
      <div
        className={`grid ${n === 1 ? "grid-cols-1" : "grid-cols-2"} gap-0.5 overflow-hidden ring-1 ring-black/10 bg-[color:var(--surface-sunken)] ${bleed ? "rounded-2xl" : "rounded-lg -mx-1 -mt-1 mb-1"}`}
        style={{ width: "100%", minWidth: "14rem", maxWidth: "20rem" }}
      >
              {shown.map((it, i) => {
          const wide = n === 3 && i === 0; // 3 foto → foto pertama lebar penuh
          const last = i === shown.length - 1;
          return (
            <button
              key={`${it.url ?? ""}-${i}`}
              type="button"
              onClick={() => setOpenIdx(i)}
              className={`relative block overflow-hidden bg-black/5 ${wide ? "col-span-2 aspect-[2/1]" : "aspect-square"}`}
            >
              <AlbumThumb url={it.url} name={it.name} isVideo={it.type === "video"} />
              {last && extra > 0 && (
                <span className="absolute inset-0 bg-black/55 text-white flex items-center justify-center text-2xl font-semibold pointer-events-none z-10">
                  +{extra}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {openIdx !== null && (
        <AlbumLightbox
          items={items}
          startIndex={openIdx}
          senderName={senderName}
          sentAt={sentAt}
          onSendReply={onSendReply}
          onClose={() => setOpenIdx(null)}
        />
      )}
    </>
  );
}

export default function AttachmentView({
  url,
  type,
  name,
  size,
  duration,
  tone = "in",
  caption,
  senderName,
  sentAt,
  bleed,
  onForward,
  onSendReply,
}: Props) {
  const [big, setBig] = useState(false);
  const [replyText, setReplyText] = useState("");
  const [sendingReply, setSendingReply] = useState(false);
  if (!url) return null;

  async function handleSendReply() {
    const t = replyText.trim();
    if (!t || !onSendReply) return;
    setSendingReply(true);
    try {
      await onSendReply(t);
      setReplyText(""); // sukses → kosongin, viewer tetap kebuka
    } catch {
      /* noop — teks dibiarin biar user bisa coba lagi */
    } finally {
      setSendingReply(false);
    }
  }

  if (type === "location") {
    return <LocationCard url={url} name={name} tone={tone} />;
  }

  if (type === "contact") {
    return <ContactCard url={url} name={name} tone={tone} />;
  }

  if (type === "voice") {
    return <VoicePlayer url={url} duration={duration} tone={tone} />;
  }

  if (type === "video_note") {
    return <VideoNotePlayer url={url} duration={duration} />;
  }

  if (isImageLike(type, name)) {
    return (
      <>
        <ChatImage url={url} name={name} bleed={bleed} onOpen={() => setBig(true)} />
        {big && (
          <Lightbox
            url={url}
            name={name}
            caption={caption}
            senderName={senderName}
            sentAt={sentAt}
            replyText={replyText}
            setReplyText={setReplyText}
            sendingReply={sendingReply}
            onSendReply={onSendReply}
            handleSendReply={handleSendReply}
            onForward={onForward}
            onClose={() => setBig(false)}
            attachType={type}
          />
        )}
      </>
    );
  }

  if (isVideoLike(type, name)) {
    return (
      <>
        <div className={`relative overflow-hidden ring-1 ring-black/10 bg-black ${bleed ? "rounded-2xl" : "rounded-lg -mx-1 -mt-1 mb-1"}`}>
          <ChatVideoThumb url={url} duration={duration} onOpen={() => setBig(true)} />
          <div className="absolute top-2 right-2">
            <DownloadButton url={url} filename={name ?? "video"} attachType={type} attachName={name} size={32} iconSize={16} className="bg-black/50 rounded-full text-white hover:!text-white" />
          </div>
        </div>
        {big && (
          <Lightbox
            kind="video"
            url={url}
            name={name}
            caption={caption}
            senderName={senderName}
            sentAt={sentAt}
            replyText={replyText}
            setReplyText={setReplyText}
            sendingReply={sendingReply}
            onSendReply={onSendReply}
            handleSendReply={handleSendReply}
            onForward={onForward}
            onClose={() => setBig(false)}
            attachType={type}
          />
        )}
      </>
    );
  }

  const cardBg = tone === "out" ? "bg-white/70" : "bg-slate-100";
  return (
    <div className={`flex items-center gap-2 ${cardBg} rounded-lg px-2 py-2`}>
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
      <DownloadButton url={url} filename={name ?? "file"} attachType={type} attachName={name} />
    </div>
  );
}

// Lightbox foto fullscreen (ala WA). Dirender via PORTAL ke <body> supaya
// `fixed inset-0` beneran se-layar — kalau dirender di dalam bubble yang
// punya CSS transform (swipe-reply), fixed malah kekurung jadi kotak kecil.
export function Lightbox({
  url,
  name,
  caption,
  senderName,
  sentAt,
  replyText = "",
  setReplyText,
  sendingReply = false,
  onSendReply,
  handleSendReply,
  onForward,
  onClose,
  onDownload,
  onPrev,
  onNext,
  attachType,
  kind = "image",
}: {
  url: string;
  name?: string | null;
  caption?: string | null;
  senderName?: string | null;
  sentAt?: string | null;
  replyText?: string;
  setReplyText?: (v: string) => void;
  sendingReply?: boolean;
  onSendReply?: (text: string) => void | Promise<void>;
  handleSendReply?: () => void;
  onForward?: () => void;
  onClose: () => void;
  onDownload?: () => void;
  onPrev?: () => void;
  onNext?: () => void;
  attachType?: string | null;
  // "video" → viewer yang sama, tapi isinya pemutar video (play/pause, seek, durasi).
  kind?: "image" | "video";
}) {
  const isVideo = kind === "video";
  // Tutup pakai tombol back Android / Esc.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
      else if (e.key === "ArrowLeft") onPrev?.();
      else if (e.key === "ArrowRight") onNext?.();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose, onPrev, onNext]);

  if (typeof document === "undefined") return null;

  const node = (
    <div
      className="fixed inset-0 z-[9999] bg-black flex flex-col"
      onClick={onClose}
      onTouchStart={(e) => e.stopPropagation()}
      // Geser/zoom di viewer jangan sampai ke MessageBubble (portal tetap nge-bubble event React).
      onTouchMove={(e) => e.stopPropagation()}
      onTouchEnd={(e) => e.stopPropagation()}
    >
      {/* Top bar — gaya WhatsApp: back + nama/waktu (kiri), aksi (kanan) */}
      <div
        className="flex items-center gap-1 px-2 py-2 text-white bg-black/30"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0"
          title="Kembali"
          aria-label="Kembali"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
        </button>
        <div className="flex-1 min-w-0 leading-tight">
          <div className="text-sm font-semibold truncate">
            {senderName || name || (isVideo ? "Video" : "Foto")}
          </div>
          {fmtWhen(sentAt) && (
            <div className="text-[11px] text-white/70 truncate">{fmtWhen(sentAt)}</div>
          )}
        </div>
        {onDownload ? (
          <button
            type="button"
            onClick={onDownload}
            className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0"
            title="Download"
            aria-label="Download"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" y1="15" x2="12" y2="3" />
            </svg>
          </button>
        ) : (
          <LightboxDownloadButton url={url} filename={name ?? (isVideo ? "video" : "foto")} attachType={attachType} attachName={name} />
        )}
        {onForward && (
          <button
            type="button"
            onClick={() => {
              onClose();
              onForward();
            }}
            className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center shrink-0"
            title="Teruskan"
            aria-label="Teruskan"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="15 17 20 12 15 7" />
              <path d="M4 18v-2a4 4 0 014-4h12" />
            </svg>
          </button>
        )}
      </div>

      {/* Gambar (bisa di-zoom) / video */}
      <div className="flex-1 min-h-0 flex items-center justify-center overflow-hidden px-4">
        {isVideo ? (
          <video
            src={url}
            controls
            autoPlay
            playsInline
            preload="metadata"
            className="max-h-full max-w-full object-contain bg-black"
            onClick={(e) => e.stopPropagation()}
          />
        ) : (
          <ZoomableImage src={url} alt={name ?? ""} />
        )}
      </div>

      {/* Album: panah navigasi antar foto */}
      {onPrev && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onPrev(); }}
          className="absolute left-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
          aria-label="Foto sebelumnya"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="15 18 9 12 15 6" /></svg>
        </button>
      )}
      {onNext && (
        <button
          type="button"
          onClick={(e) => { e.stopPropagation(); onNext(); }}
          className="absolute right-2 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/10 hover:bg-white/20 text-white flex items-center justify-center"
          aria-label="Foto berikutnya"
        >
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><polyline points="9 18 15 12 9 6" /></svg>
        </button>
      )}

      {/* Caption (lihat keterangan foto) */}
      {caption && caption.trim() && (
        <div
          className="px-4 py-3 text-white text-sm bg-black/40 whitespace-pre-wrap break-words max-h-32 overflow-y-auto"
          onClick={(e) => e.stopPropagation()}
        >
          {caption}
        </div>
      )}

      {/* Bar balas (ala WA) — kirim balasan ke foto tanpa keluar viewer */}
      {onSendReply && (
        <div
          className="px-3 py-2 bg-black/40"
          style={{ paddingBottom: "max(0.5rem, env(safe-area-inset-bottom))" }}
          onClick={(e) => e.stopPropagation()}
        >
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSendReply?.();
            }}
            className="flex items-center gap-2"
          >
            <input
              value={replyText}
              onChange={(e) => setReplyText?.(e.target.value)}
              placeholder="Balas"
              className="flex-1 min-w-0 bg-white/15 text-white placeholder-white/50 rounded-full px-4 py-2.5 text-sm outline-none focus:bg-white/20"
            />
            <button
              type="submit"
              disabled={!replyText.trim() || sendingReply}
              className="w-10 h-10 shrink-0 rounded-full bg-[#0891b2] text-white flex items-center justify-center disabled:opacity-40"
              aria-label="Kirim balasan"
              title="Kirim"
            >
              <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <line x1="22" y1="2" x2="11" y2="13" />
                <polygon points="22 2 15 22 11 13 2 9 22 2" />
              </svg>
            </button>
          </form>
        </div>
      )}
    </div>
  );

  return createPortal(node, document.body);
}