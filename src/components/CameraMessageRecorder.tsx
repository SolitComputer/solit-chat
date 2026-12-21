"use client";
import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";

type Props = {
  onCancel: () => void;
  onDone: (file: File, durationSec: number) => Promise<void> | void;
};

const MAX_DURATION_SEC = 60;

function fmt(sec: number) {
  const s = Math.max(0, Math.floor(sec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

// Pilih mime yang beneran didukung MediaRecorder di device ini.
// Prioritas mp4 (universal: iOS Safari + Android WebView bisa play).
// Fallback webm/vp8+opus → webm biasa (Android Chrome/WebView).
function pickVideoMime(): string {
  const cands = [
    "video/mp4;codecs=h264,aac",
    "video/mp4;codecs=avc1.42E01E,mp4a.40.2",
    "video/mp4",
    "video/webm;codecs=vp9,opus",
    "video/webm;codecs=vp8,opus",
    "video/webm",
  ];
  const MR = typeof window !== "undefined" ? (window as any).MediaRecorder : null;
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

export default function CameraMessageRecorder({ onCancel, onDone }: Props) {
  type Phase = "idle" | "recording" | "preview";
  const [phase, setPhase] = useState<Phase>("idle");
  const [facing, setFacing] = useState<"user" | "environment">("user");
  const [elapsed, setElapsed] = useState(0);
  const [duration, setDuration] = useState(0);
  const [blobUrl, setBlobUrl] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const [previewPlaying, setPreviewPlaying] = useState(false);

  const streamRef = useRef<MediaStream | null>(null);
  const mrRef = useRef<any>(null);
  const chunksRef = useRef<Blob[]>([]);
  const startedAtRef = useRef<number>(0);
  const tickRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const liveVideoRef = useRef<HTMLVideoElement | null>(null);
  const previewVideoRef = useRef<HTMLVideoElement | null>(null);
  const mimeRef = useRef<string>("");
  const unmountedRef = useRef(false);

  // Hentikan SEMUA track supaya LED kamera mati — wajib dipanggil tiap stop/kirim/cancel/unmount.
  function stopStream() {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try {
          t.stop();
        } catch {
          /* noop */
        }
      });
      streamRef.current = null;
    }
  }

  async function acquireStream(face: "user" | "environment") {
    if (!navigator.mediaDevices?.getUserMedia) {
      throw new Error("Kamera tidak didukung browser ini");
    }
    // Minta kamera + mikrofon. facingMode ideal — kalau cuma 1 kamera, browser
    // pilih yang ada.
    const constraints: MediaStreamConstraints = {
      video: { facingMode: { ideal: face } },
      audio: true,
    };
    const stream = await navigator.mediaDevices.getUserMedia(constraints);
    streamRef.current = stream;
    if (liveVideoRef.current) {
      liveVideoRef.current.srcObject = stream;
      try {
        await liveVideoRef.current.play();
      } catch {
        /* beberapa browser throw pas autoplay — abaikan */
      }
    }
  }

  // Mount: acquire stream pertama kali (facing user)
  useEffect(() => {
    unmountedRef.current = false;
    (async () => {
      try {
        await acquireStream("user");
      } catch (e: any) {
        setErr(
          e?.name === "NotAllowedError" || e?.name === "SecurityError"
            ? "Izinkan akses kamera & mikrofon untuk mengirim pesan kamera."
            : e?.message || "Tidak bisa pakai kamera"
        );
      }
    })();
    return () => {
      unmountedRef.current = true;
      if (tickRef.current) clearInterval(tickRef.current);
      try {
        if (mrRef.current?.state === "recording") mrRef.current.stop();
      } catch {
        /* noop */
      }
      stopStream();
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function flipCamera() {
    if (phase !== "idle" || err) return;
    const next = facing === "user" ? "environment" : "user";
    stopStream();
    try {
      await acquireStream(next);
      setFacing(next);
    } catch (e: any) {
      // Gagal flip → balikkan ke facing lama.
      try {
        await acquireStream(facing);
      } catch {
        /* noop */
      }
      setErr(e?.message || "Tidak bisa ganti kamera");
    }
  }

  function startRecording() {
    if (phase !== "idle" || !streamRef.current || err) return;
    const mime = pickVideoMime();
    mimeRef.current = mime;
    try {
      const MR = (window as any).MediaRecorder;
      const mr = mime
        ? new MR(streamRef.current, { mimeType: mime })
        : new MR(streamRef.current);
      mrRef.current = mr;
      chunksRef.current = [];
      mr.ondataavailable = (e: any) => {
        if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
      };
      mr.onstop = () => {
        if (unmountedRef.current) return;
        const blob = new Blob(chunksRef.current, {
          type: mimeRef.current || "video/webm",
        });
        const url = URL.createObjectURL(blob);
        const secs = Math.min(
          MAX_DURATION_SEC,
          Math.max(1, Math.round((Date.now() - startedAtRef.current) / 1000))
        );
        setBlobUrl(url);
        setDuration(secs);
        setPhase("preview");
        // Setelah dapat blob, matikan kamera — preview pakai blob URL, bukan live stream.
        stopStream();
      };
      mr.start();
      startedAtRef.current = Date.now();
      setPhase("recording");
      setElapsed(0);
      tickRef.current = setInterval(() => {
        const sec = Math.floor((Date.now() - startedAtRef.current) / 1000);
        setElapsed(sec);
        if (sec >= MAX_DURATION_SEC) {
          stopRecording();
        }
      }, 200);
    } catch (e: any) {
      setErr(e?.message || "Tidak bisa mulai merekam");
    }
  }

  function stopRecording() {
    if (tickRef.current) {
      clearInterval(tickRef.current);
      tickRef.current = null;
    }
    try {
      if (mrRef.current?.state === "recording") mrRef.current.stop();
    } catch {
      /* noop */
    }
  }

  async function retake() {
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    setBlobUrl(null);
    setDuration(0);
    setElapsed(0);
    setPreviewPlaying(false);
    setPhase("idle");
    try {
      await acquireStream(facing);
    } catch (e: any) {
      setErr(e?.message || "Tidak bisa pakai kamera");
    }
  }

  function cancel() {
    if (tickRef.current) clearInterval(tickRef.current);
    try {
      if (mrRef.current?.state === "recording") mrRef.current.stop();
    } catch {
      /* noop */
    }
    stopStream();
    if (blobUrl) URL.revokeObjectURL(blobUrl);
    onCancel();
  }

  function togglePreview() {
    const v = previewVideoRef.current;
    if (!v) return;
    if (v.paused) {
      v.play().then(() => setPreviewPlaying(true)).catch(() => {});
    } else {
      v.pause();
      setPreviewPlaying(false);
    }
  }

  async function sendIt() {
    if (!blobUrl || sending) return;
    setSending(true);
    try {
      const resp = await fetch(blobUrl);
      const blob = await resp.blob();
      const mime = mimeRef.current || blob.type || "video/webm";
      const ext = mime.includes("mp4") ? "mp4" : "webm";
      const file = new File([blob], `video-note-${Date.now()}.${ext}`, {
        type: mime,
      });
      await onDone(file, duration);
    } catch (e: any) {
      setErr(e?.message || "Gagal kirim");
      setSending(false);
    }
  }

  // Tutup pakai tombol back Android / Esc.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") cancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [blobUrl]);

  // Progress ring 0..1 (saat recording).
  const progress = Math.min(1, elapsed / MAX_DURATION_SEC);
  const CIRC = 2 * Math.PI * 140; // radius 140

  if (typeof document === "undefined") return null;

  const node = (
    <div className="fixed inset-0 z-[9999] bg-black text-white flex flex-col">
      {/* Top bar */}
      <div className="flex items-center justify-between px-3 py-3">
        <button
          type="button"
          onClick={cancel}
          className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center"
          aria-label="Tutup"
          title="Tutup"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
        <div className="text-sm font-medium opacity-90">
          {phase === "recording"
            ? `Merekam · ${fmt(elapsed)}`
            : phase === "preview"
              ? `Preview · ${fmt(duration)}`
              : "Pesan Kamera"}
        </div>
        {phase === "idle" ? (
          <button
            type="button"
            onClick={flipCamera}
            disabled={!!err}
            className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center disabled:opacity-40"
            aria-label="Ganti kamera"
            title="Ganti kamera"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M23 4v6h-6" />
              <path d="M1 20v-6h6" />
              <path d="M3.51 9A9 9 0 0121 10M21 15a9 9 0 01-17.49 1" />
            </svg>
          </button>
        ) : (
          <div className="w-10 h-10" />
        )}
      </div>

      {/* Stage lingkaran */}
      <div className="flex-1 flex items-center justify-center px-6">
        <div className="relative" style={{ width: 300, height: 300 }}>
          {/* Lingkaran video */}
          <div
            className="absolute inset-[10px] rounded-full overflow-hidden bg-black ring-1 ring-white/10"
            style={{ borderRadius: "50%" }}
          >
            {err ? (
              <div className="w-full h-full flex items-center justify-center text-center px-6 text-sm text-white/80">
                {err}
              </div>
            ) : phase === "preview" && blobUrl ? (
              <video
                ref={previewVideoRef}
                src={blobUrl}
                playsInline
                controls={false}
                className="w-full h-full object-cover"
                onEnded={() => setPreviewPlaying(false)}
                onClick={togglePreview}
              />
            ) : (
              <video
                ref={liveVideoRef}
                autoPlay
                muted
                playsInline
                className="w-full h-full object-cover"
                style={{
                  // Mirror live view kalau kamera depan (biar user ngerasa normal).
                  transform: facing === "user" ? "scaleX(-1)" : "none",
                }}
              />
            )}
          </div>

          {/* Progress ring (saat recording) */}
          {phase === "recording" && (
            <svg
              className="absolute inset-0"
              width={300}
              height={300}
              viewBox="0 0 300 300"
              style={{ transform: "rotate(-90deg)" }}
              aria-hidden
            >
              <circle
                cx={150}
                cy={150}
                r={140}
                fill="none"
                stroke="rgba(255,255,255,0.15)"
                strokeWidth={6}
              />
              <circle
                cx={150}
                cy={150}
                r={140}
                fill="none"
                stroke="#ef4444"
                strokeWidth={6}
                strokeLinecap="round"
                strokeDasharray={CIRC}
                strokeDashoffset={CIRC * (1 - progress)}
                style={{ transition: "stroke-dashoffset 200ms linear" }}
              />
            </svg>
          )}

          {/* Play overlay saat preview paused */}
          {phase === "preview" && !previewPlaying && (
            <button
              type="button"
              onClick={togglePreview}
              className="absolute inset-[10px] flex items-center justify-center"
              style={{ borderRadius: "50%" }}
              aria-label="Putar preview"
            >
              <span className="w-14 h-14 rounded-full bg-black/55 flex items-center justify-center">
                <svg width="26" height="26" viewBox="0 0 24 24" fill="white">
                  <path d="M8 5v14l11-7z" />
                </svg>
              </span>
            </button>
          )}
        </div>
      </div>

      {/* Bottom controls */}
      <div
        className="px-6 pt-2 pb-6 flex items-center justify-center gap-10"
        style={{ paddingBottom: "max(1.5rem, env(safe-area-inset-bottom))" }}
      >
        {phase === "idle" && (
          <>
            <button
              type="button"
              onClick={cancel}
              className="w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center"
              aria-label="Batal"
              title="Batal"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="18" y1="6" x2="6" y2="18" />
                <line x1="6" y1="6" x2="18" y2="18" />
              </svg>
            </button>
            <button
              type="button"
              onClick={startRecording}
              disabled={!!err}
              className="relative w-20 h-20 rounded-full bg-white flex items-center justify-center active:scale-95 transition-transform disabled:opacity-50"
              aria-label="Rekam"
              title="Rekam"
            >
              <span className="w-16 h-16 rounded-full bg-red-500" />
            </button>
            <button
              type="button"
              onClick={flipCamera}
              disabled={!!err}
              className="w-12 h-12 rounded-full bg-white/10 hover:bg-white/20 flex items-center justify-center disabled:opacity-40"
              aria-label="Ganti kamera"
              title="Ganti kamera"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M23 4v6h-6" />
                <path d="M1 20v-6h6" />
                <path d="M3.51 9A9 9 0 0121 10M21 15a9 9 0 01-17.49 1" />
              </svg>
            </button>
          </>
        )}

        {phase === "recording" && (
          <button
            type="button"
            onClick={stopRecording}
            className="relative w-20 h-20 rounded-full bg-white flex items-center justify-center active:scale-95 transition-transform"
            aria-label="Stop rekam"
            title="Stop rekam"
          >
            <span className="w-8 h-8 rounded-md bg-red-500" />
          </button>
        )}

        {phase === "preview" && (
          <>
            <button
              type="button"
              onClick={retake}
              disabled={sending}
              className="px-5 py-2.5 rounded-full bg-white/10 hover:bg-white/20 text-sm font-medium disabled:opacity-50"
            >
              Ulangi
            </button>
            <button
              type="button"
              onClick={sendIt}
              disabled={sending}
              className="px-6 py-2.5 rounded-full bg-[#0891b2] hover:bg-[#0e7490] text-sm font-semibold flex items-center gap-2 disabled:opacity-60"
            >
              {sending ? (
                <span className="w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
              ) : (
                <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor">
                  <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
                </svg>
              )}
              Kirim
            </button>
          </>
        )}
      </div>
    </div>
  );

  return createPortal(node, document.body);
}
