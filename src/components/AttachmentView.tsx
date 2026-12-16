"use client";
import { useState } from "react";
import { formatBytes } from "@/lib/format";

type Props = {
  url?: string | null;
  type?: string | null; // "image" | "file" | "video" | "gif"
  name?: string | null;
  size?: number | null;
  tone?: "out" | "in";
};

export default function AttachmentView({ url, type, name, size, tone = "in" }: Props) {
  const [big, setBig] = useState(false);
  if (!url) return null;

  if (type === "image" || type === "gif") {
    return (
      <>
        <button
          type="button"
          onClick={() => setBig(true)}
          className="block overflow-hidden rounded-lg -mx-1 -mt-1 mb-1 ring-1 ring-black/10"
        >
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
            <img src={url} alt={name ?? ""} className="max-h-full max-w-full object-contain" />
          </div>
        )}
      </>
    );
  }

  if (type === "video") {
    return (
      <div className="-mx-1 -mt-1 mb-1 rounded-lg overflow-hidden ring-1 ring-black/10 bg-black">
        <video
          src={url}
          controls
          preload="metadata"
          className="max-h-72 w-auto max-w-full block"
        />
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
