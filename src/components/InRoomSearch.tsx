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
};

export default function InRoomSearch({
  value,
  total,
  index,
  onChange,
  onPrev,
  onNext,
  onClose,
}: Props) {
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  return (
    <div className="bg-amber-50 border-b border-amber-200 px-3 py-1.5 flex items-center gap-2">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#b45309" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <circle cx="11" cy="11" r="8" />
        <line x1="21" y1="21" x2="16.65" y2="16.65" />
      </svg>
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
      <button
        type="button"
        onClick={onClose}
        className="w-7 h-7 rounded hover:bg-amber-100 flex items-center justify-center text-amber-800"
        title="Tutup"
        aria-label="Tutup"
      >
        ✕
      </button>
    </div>
  );
}
