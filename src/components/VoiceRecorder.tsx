"use client";
import { useEffect, useRef, useState } from "react";

type Props = {
  onCancel: () => void;
  onDone: (file: File, durationSec: number) => Promise<void> | void;
};

function fmt(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

function pickMime(): string {
  // Prioritas mp4/aac dulu — paling universal buat playback di Android
  // WebView (Capacitor), iOS Safari, dan Chromium. WebM/opus kadang bisa
  // DI-record tapi gagal DI-play balik di Android WebView tertentu.
  const cands = [
    "audio/mp4;codecs=mp4a.40.2",
    "audio/mp4",
    "audio/aac",
    "audio/webm;codecs=opus",
    "audio/webm",
    "audio/ogg;codecs=opus",
  ];
  const MR = (typeof window !== "undefined" ? (window as any).MediaRecorder : null);
  if (!MR) return "";
  for (const t of cands) {
    try {
      if (MR.isTypeSupported && MR.isTypeSupported(t)) return t;
    } catch {
      /* noop */
    }
  }
  return "";
}

export default function VoiceRecorder({ onCancel, onDone }: Props) {
  const [phase, setPhase] = useState<"recording" | "preview">("recording");
  const [elapsed, setElapsed] = useState(0);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [duration, setDuration] = useState(0);
  const [err, setErr] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [sending, setSending] = useState(false);

  const mrRef = useRef<any>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const startedAtRef = useRef<number>(0);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const mimeRef = useRef<string>("");

  // Mulai rekam begitu komponen di-mount
  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error("Mikrofon tidak didukung browser ini");
        }
        const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        const mime = pickMime();
        mimeRef.current = mime;
        const MR = (window as any).MediaRecorder;
        const mr = mime ? new MR(stream, { mimeType: mime }) : new MR(stream);
        mrRef.current = mr;
        chunksRef.current = [];
        mr.ondataavailable = (e: any) => {
          if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
        };
        mr.onstop = () => {
          const blob = new Blob(chunksRef.current, {
            type: mimeRef.current || "audio/webm",
          });
          const url = URL.createObjectURL(blob);
          setBlobUrl(url);
          const secs = Math.round((Date.now() - startedAtRef.current) / 1000);
          setDuration(Math.max(1, secs));
          setPhase("preview");
          if (streamRef.current) {
            streamRef.current.getTracks().forEach((t) => t.stop());
            streamRef.current = null;
          }
        };
        mr.start();
        startedAtRef.current = Date.now();
        tickRef.current = setInterval(() => {
          setElapsed(Math.floor((Date.now() - startedAtRef.current) / 1000));
        }, 250);
      } catch (e: any) {
        setErr(e?.message || "Tidak bisa pakai mikrofon");
        setTimeout(() => onCancel(), 1500);
      }
    })();
    return () => {
      cancelled = true;
      if (tickRef.current) clearInterval(tickRef.current);
      if (mrRef.current?.state === "recording") {
        try { mrRef.current.stop(); } catch { /* noop */ }
      }
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
      }
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  function stopAndPreview() {
    if (tickRef.current) clearInterval(tickRef.current);
    try {
      if (mrRef.current?.state === "recording") mrRef.current.stop();
    } catch {
      /* noop */
    }
  }

  function cancel() {
    if (tickRef.current) clearInterval(tickRef.current);
    try {
      if (mrRef.current?.state === "recording") mrRef.current.stop();
    } catch {
      /* noop */
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    onCancel();
  }

  function togglePlay() {
    if (!blobUrl) return;
    if (!audioRef.current) {
      const a = new Audio(blobUrl);
      audioRef.current = a;
      a.addEventListener("ended", () => setPlaying(false));
    }
    if (audioRef.current.paused) {
      audioRef.current.play();
      setPlaying(true);
    } else {
      audioRef.current.pause();
      setPlaying(false);
    }
  }

  async function sendIt() {
    if (!blobUrl || sending) return;
    setSending(true);
    try {
      const resp = await fetch(blobUrl);
      const blob = await resp.blob();
      const ext = (mimeRef.current || "audio/webm").includes("mp4") ? "m4a" : "webm";
      const file = new File([blob], `voice-${Date.now()}.${ext}`, {
        type: blob.type || "audio/webm",
      });
      await onDone(file, duration);
    } catch (e: any) {
      setErr(e?.message || "Gagal kirim");
      setSending(false);
    }
  }

  return (
    <div className="bg-white rounded-xl shadow-sm ring-1 ring-slate-200 px-3 py-2 flex items-center gap-2">
      {phase === "recording" ? (
        <>
          <span className="w-2.5 h-2.5 rounded-full bg-red-500 animate-pulse shrink-0" />
          <span className="text-sm text-slate-700">
            Merekam · <span className="tabular-nums">{fmt(elapsed)}</span>
          </span>
          {err && <span className="text-xs text-red-600 ml-2">{err}</span>}
          <div className="flex-1" />
          <button
            type="button"
            onClick={cancel}
            className="text-sm text-slate-600 hover:text-red-600 px-2"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={stopAndPreview}
            className="w-10 h-10 rounded-full bg-[#0891b2] hover:bg-[#0e7490] text-white flex items-center justify-center"
            title="Stop rekam"
            aria-label="Stop rekam"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
              <rect x="6" y="6" width="12" height="12" rx="1" />
            </svg>
          </button>
        </>
      ) : (
        <>
          <button
            type="button"
            onClick={togglePlay}
            className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center shrink-0"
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
          <span className="text-sm text-slate-700">
            Preview · <span className="tabular-nums">{fmt(duration)}</span>
          </span>
          {err && <span className="text-xs text-red-600 ml-2">{err}</span>}
          <div className="flex-1" />
          <button
            type="button"
            onClick={cancel}
            className="text-sm text-slate-600 hover:text-red-600 px-2"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={sendIt}
            disabled={sending}
            className="w-10 h-10 rounded-full bg-[#0891b2] hover:bg-[#0e7490] text-white flex items-center justify-center disabled:opacity-50"
            title="Kirim"
            aria-label="Kirim"
          >
            {sending ? (
              <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
            ) : (
              <svg width="18" height="18" viewBox="0 0 24 24" fill="currentColor">
                <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
              </svg>
            )}
          </button>
        </>
      )}
    </div>
  );
}
