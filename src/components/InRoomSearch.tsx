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
  onPickDate?: (ymd: string) => void; // loncat ke pesan tanggal tertentu (poin 16)
};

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
    <div className="bg-amber-50 border-b border-amber-200 px-2 py-1.5 flex items-center gap-2">
      {/* BATCH 2.4: panah back di KIRI = tutup search (ganti X yang dulu di kanan). */}
      <button
        type="button"
        onClick={onClose}
        className="w-8 h-8 rounded-full hover:bg-amber-100 flex items-center justify-center text-amber-800 shrink-0"
        title="Tutup"
        aria-label="Tutup"
      >
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <line x1="19" y1="12" x2="5" y2="12" />
          <polyline points="12 19 5 12 12 5" />
        </svg>
      </button>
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
        className="flex-1 bg-white rounded-md px-2 py-1 text-sm outline-none ring-1 ring-amber-200 focus:ring-amber-400"
      />
      <div className="text-xs text-amber-800 tabular-nums min-w-[52px] text-right">
        {total === 0 ? (value ? "0 hasil" : "") : `${index + 1}/${total}`}
      </div>
      {onPickDate && (
        <label
          className="relative w-7 h-7 rounded hover:bg-amber-100 flex items-center justify-center text-amber-800 cursor-pointer"
          title="Cari per tanggal"
        >
          <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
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
        className="w-7 h-7 rounded hover:bg-amber-100 flex items-center justify-center text-amber-800 disabled:opacity-40"
        title="Sebelumnya"
        aria-label="Sebelumnya"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="18 15 12 9 6 15" />
        </svg>
      </button>
      <button
        type="button"
        onClick={onNext}
        disabled={total === 0}
        className="w-7 h-7 rounded hover:bg-amber-100 flex items-center justify-center text-amber-800 disabled:opacity-40"
        title="Berikutnya"
        aria-label="Berikutnya"
      >
        <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="6 9 12 15 18 9" />
        </svg>
      </button>
    </div>
  );
}
