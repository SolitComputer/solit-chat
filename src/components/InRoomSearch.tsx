"use client";
import { useEffect, useRef } from "react";

type Props = {
  value: string;
  total: number;
  index: number; // 0-based current hit
  onChange: (v: string) => void;
  onPrev: () => void;
  onNext: () => void;
  onClose: () => void;
  onPickDate?: (ymd: string) => void; // loncat ke pesan tanggal tertentu
};

// REVISI BATCH 2: Search bar in-chat sekarang MENGGANTIKAN header chat
// (ala WhatsApp). Tinggi & padding disamain supaya transisi mulus.
// Panah back kiri = tutup search → header chat balik.
export default function InRoomSearch({
  value,
  total,
  index,
  onChange,
  onPrev,
  onNext,
  onClose,
  onPickDate,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <div className="bg-white text-slate-900 px-2 py-2 flex items-center gap-1.5 shrink-0 border-b border-[color:var(--border-default)] min-h-[60px]">
      {/* Panah back kiri = tutup search */}
      <button
        type="button"
        onClick={onClose}
        className="w-9 h-9 rounded-full hover:bg-slate-100 text-slate-600 flex items-center justify-center shrink-0"
        title="Tutup"
        aria-label="Tutup"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <line x1="19" y1="12" x2="5" y2="12" />
          <polyline points="12 19 5 12 12 5" />
        </svg>
      </button>
       <div className="relative flex-1 min-w-0">
        <input
          ref={inputRef}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              if (e.shiftKey) onPrev();
              else onNext();
            } else if (e.key === "Escape") {
              onClose();
            }
          }}
          placeholder="Cari di percakapan..."
          className="w-full bg-slate-100 rounded-full pl-4 pr-10 py-2 text-[14px] outline-none focus:ring-1 focus:ring-[color:var(--brand-600)]/30"
        />
        {value.length > 0 && (
          <button
            type="button"
            onClick={() => onChange("")}
            className="absolute right-2.5 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full bg-slate-300 dark:bg-slate-600 hover:bg-slate-400 dark:hover:bg-slate-500 flex items-center justify-center text-white active:scale-90 transition-all"
            aria-label="Hapus pencarian"
            title="Hapus pencarian"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
              <line x1="18" y1="6" x2="6" y2="18" />
              <line x1="6" y1="6" x2="18" y2="18" />
            </svg>
          </button>
        )}
      </div>
      <div className="text-[12px] text-slate-500 tabular-nums min-w-[52px] text-center shrink-0">
        {total === 0 ? (value ? "0 hasil" : "") : `${index + 1}/${total}`}
      </div>
      {onPickDate && (
        <label
          className="relative w-9 h-9 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600 cursor-pointer shrink-0"
          title="Cari per tanggal"
        >
          <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="3" y="4" width="18" height="18" rx="2" ry="2" />
            <line x1="16" y1="2" x2="16" y2="6" />
            <line x1="8" y1="2" x2="8" y2="6" />
            <line x1="3" y1="10" x2="21" y2="10" />
          </svg>
          <input
            type="date"
            onChange={(e) => {
              if (e.target.value) onPickDate(e.target.value);
            }}
            className="absolute inset-0 opacity-0 cursor-pointer"
            aria-label="Pilih tanggal"
          />
        </label>
      )}
      <button
        type="button"
        onClick={onPrev}
        disabled={total === 0}
        className="w-9 h-9 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600 disabled:opacity-40 shrink-0"
        title="Sebelumnya"
        aria-label="Sebelumnya"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="18 15 12 9 6 15" />
        </svg>
      </button>
      <button
        type="button"
        onClick={onNext}
        disabled={total === 0}
        className="w-9 h-9 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-600 disabled:opacity-40 shrink-0"
        title="Berikutnya"
        aria-label="Berikutnya"
      >
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
    </div>
  );
}
