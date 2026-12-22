"use client";
import { useEffect, useRef } from "react";

type Props = {
  // BATCH 3 #5: tambah flag `multiple` untuk "Foto & Video" (bisa pilih banyak).
  onPickFile: (
    accept: string,
    capture?: "environment" | "user",
    multiple?: boolean
  ) => void;
  onPickPoll: () => void;
  onClose: () => void;
};

type Item = {
  key: string;
  label: string;
  accept?: string;
  capture?: "environment" | "user";
  color: string;
  icon: React.ReactNode;
  action: "file" | "poll";
  multiple?: boolean;
};

const ITEMS: Item[] = [
  {
    key: "doc",
    label: "Dokumen",
    accept: ".pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.csv,.zip,.rar",
    color: "#6366f1",
    action: "file",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8z" />
        <polyline points="14 2 14 8 20 8" />
      </svg>
    ),
  },
  {
    key: "media",
    label: "Foto & Video",
    accept: "image/*,video/*",
    color: "#ec4899",
    action: "file",
    multiple: true,
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <rect x="3" y="3" width="18" height="18" rx="2" ry="2" />
        <circle cx="8.5" cy="8.5" r="1.5" />
        <polyline points="21 15 16 10 5 21" />
      </svg>
    ),
  },
  {
    key: "camera",
    label: "Kamera",
    accept: "image/*",
    capture: "environment",
    color: "#f43f5e",
    action: "file",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z" />
        <circle cx="12" cy="13" r="4" />
      </svg>
    ),
  },
  {
    key: "poll",
    label: "Polling",
    color: "#f59e0b",
    action: "poll",
    icon: (
      <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        <path d="M18 20V10M12 20V4M6 20v-6" />
      </svg>
    ),
  },
];

export default function AttachPopup({ onPickFile, onPickPoll, onClose }: Props) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} />
      <div
        ref={ref}
        className="absolute bottom-full mb-2 left-0 z-40 bg-white rounded-xl shadow-xl border p-2 w-56"
      >
        {ITEMS.map((it) => (
          <button
            key={it.key}
            type="button"
            onClick={() => {
              if (it.action === "poll") onPickPoll();
              else onPickFile(it.accept ?? "*/*", it.capture, it.multiple);
              onClose();
            }}
            className="w-full flex items-center gap-3 px-2 py-2 rounded-lg hover:bg-slate-100 text-left"
          >
            <span
              className="w-9 h-9 rounded-full flex items-center justify-center shrink-0"
              style={{ background: it.color }}
            >
              {it.icon}
            </span>
            <span className="text-sm">{it.label}</span>
          </button>
        ))}
      </div>
    </>
  );
}
