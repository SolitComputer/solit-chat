"use client";
import { useState } from "react";
import { formatBytes } from "@/lib/format";

type Props = {
  url?: string | null;
  type?: string | null; // "image" | "file"
  name?: string | null;
  size?: number | null;
  tone?: "out" | "in";
};

export default function AttachmentView({ url, type, name, size, tone = "in" }: Props) {
  const [big, setBig] = useState(false);
  if (!url) return null;

  if (type === "image") {
    return (
      <>
        <button
          type="button"
          onClick={() => setBig(true)}
          className="block overflow-hidden rounded-lg -mx-1 -mt-1 mb-1"
        >
          <img
            src={url}
            alt={name ?? ""}
            className="max-h-72 w-auto max-w-full object-cover block"
          />
        </button>
        {big && (
          <div
            className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4"
            onClick={() => setBig(false)}
          >
            <img
              src={url}
              alt={name ?? ""}
              className="max-h-full max-w-full object-contain"
            />
          </div>
        )}
      </>
    );
  }

  const cardBg = tone === "out" ? "bg-white/70" : "bg-black/5";
  return (
    <a
      href={url}
      download={name ?? undefined}
      target="_blank"
      rel="noreferrer"
      className={`flex items-center gap-2 ${cardBg} rounded-lg px-2 py-2 hover:opacity-90`}
    >
      <div className="w-9 h-9 rounded bg-white/70 flex items-center justify-center text-gray-600 shrink-0">
        📎
      </div>
      <div className="min-w-0 flex-1">
        <div className="text-sm truncate">{name ?? "Lampiran"}</div>
        <div className="text-xs text-gray-500">{formatBytes(size)}</div>
      </div>
    </a>
  );
}
