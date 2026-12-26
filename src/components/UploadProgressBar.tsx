"use client";
// Komponen progress bar upload reusable — dipakai saat kirim foto/video
// (via Composer biasa & MultiPhotoPreview fullscreen).
// 2 varian:
//   - "bar"     : progress bar horizontal (untuk preview file tunggal di Composer)
//   - "overlay" : overlay bulat di atas thumbnail (untuk rail multi-foto)
// Status: uploading | done | error — masing-masing punya tampilan beda.
// Mendukung dark mode via token --brand-* / dark: class.
import { formatBytes } from "@/lib/format";

export type UploadStatus = "uploading" | "done" | "error";

type Props = {
  progress: number;                // 0..100
  status: UploadStatus;
  loaded?: number;                 // byte sudah terunggah (opsional)
  total?: number;                  // total byte file (opsional)
  errorMessage?: string | null;
  onRetry?: () => void;
  variant?: "bar" | "overlay";
  className?: string;
};

export default function UploadProgressBar({
  progress,
  status,
  loaded,
  total,
  errorMessage,
  onRetry,
  variant = "bar",
  className = "",
}: Props) {
  const pct = Math.max(0, Math.min(100, Math.round(progress)));

  if (variant === "overlay") {
    return (
      <div
        className={`absolute inset-0 flex items-center justify-center bg-black/60 backdrop-blur-[2px] text-white ${className}`}
        aria-label={
          status === "error"
            ? "Upload gagal"
            : status === "done"
              ? "Berhasil diunggah"
              : `Mengunggah ${pct}%`
        }
      >
        {status === "error" ? (
          <div className="flex flex-col items-center gap-1 text-center px-1 animate-upload-shake">
            <span className="w-7 h-7 rounded-full bg-red-500 flex items-center justify-center ring-2 ring-white/50 shadow-lg shadow-red-500/40 animate-pulse">
              <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                <line x1="12" y1="8" x2="12" y2="13" />
                <line x1="12" y1="17" x2="12.01" y2="17" />
              </svg>
            </span>
            <span className="text-[9px] leading-tight font-bold tracking-wide">Gagal</span>
            {onRetry && (
              // Pakai <span role="button"> (BUKAN <button>) karena parent di MultiPhotoPreview
              // sudah <button> (thumb select). HTML melarang nested <button>.
              <span
                role="button"
                tabIndex={0}
                onClick={(e) => {
                  e.stopPropagation();
                  onRetry();
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    e.stopPropagation();
                    onRetry();
                  }
                }}
                className="text-[9px] font-semibold px-1.5 py-0.5 rounded-full bg-white/15 hover:bg-white/25 cursor-pointer select-none transition-colors"
              >
                Coba lagi
              </span>
            )}
          </div>
        ) : status === "done" ? (
          <span className="w-10 h-10 rounded-full bg-gradient-to-br from-emerald-400 to-emerald-600 flex items-center justify-center ring-2 ring-white/50 shadow-lg shadow-emerald-500/50 animate-upload-pop">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="20 6 9 17 4 12" />
            </svg>
          </span>
        ) : (
          <div className="relative w-12 h-12">
            <svg width="48" height="48" viewBox="0 0 48 48" style={{ transform: "rotate(-90deg)" }}>
              <defs>
                <linearGradient id="uploadRingGrad" x1="0%" y1="0%" x2="100%" y2="100%">
                  <stop offset="0%" stopColor="#5eead4" />
                  <stop offset="100%" stopColor="#14b8a6" />
                </linearGradient>
              </defs>
              <circle cx="24" cy="24" r="20" fill="none" stroke="rgba(255,255,255,0.22)" strokeWidth="3.5" />
              <circle
                cx="24"
                cy="24"
                r="20"
                fill="none"
                stroke="url(#uploadRingGrad)"
                strokeWidth="3.5"
                strokeLinecap="round"
                strokeDasharray={2 * Math.PI * 20}
                strokeDashoffset={2 * Math.PI * 20 * (1 - pct / 100)}
                style={{
                  transition: "stroke-dashoffset 200ms ease-out",
                  filter: "drop-shadow(0 0 4px rgba(94,234,212,0.7))",
                }}
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-[11px] font-bold tabular-nums drop-shadow-[0_1px_2px_rgba(0,0,0,0.7)]">
              {pct}%
            </span>
          </div>
        )}
      </div>
    );
  }

  // Varian "bar" (default) — dipakai di preview file Composer.
  return (
    <div className={`w-full ${className}`}>
      {status === "error" ? (
        <div className="flex items-center gap-2">
          <div className="flex-1 min-w-0">
            <div className="text-[12px] font-semibold text-red-600 dark:text-red-400">
              Upload gagal
            </div>
            {errorMessage && (
              <div className="text-[11px] text-red-500 dark:text-red-400/80 truncate">
                {errorMessage}
              </div>
            )}
          </div>
          {onRetry && (
            <button
              type="button"
              onClick={onRetry}
              className="text-[11px] font-semibold text-[color:var(--brand-700)] hover:underline shrink-0"
            >
              Coba lagi
            </button>
          )}
        </div>
      ) : (
        <>
          <div className="flex items-center justify-between gap-2 mb-1">
            <span className="text-[11px] font-medium text-slate-600 dark:text-slate-300 truncate">
              {status === "done"
                ? "Berhasil diunggah"
                : loaded !== undefined && total !== undefined && total > 0
                  ? `Mengunggah · ${formatBytes(loaded)} / ${formatBytes(total)}`
                  : "Mengunggah..."}
            </span>
            <span className="text-[11px] font-bold tabular-nums text-[color:var(--brand-700)] shrink-0">
              {pct}%
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-200 dark:bg-slate-700 overflow-hidden">
            <div
              className="h-full bg-[color:var(--brand-600)] transition-[width] duration-150 ease-out"
              style={{ width: `${pct}%` }}
            />
          </div>
        </>
      )}
    </div>
  );
}