"use client";
import { useRef, useState } from "react";
import { formatBytes } from "@/lib/format";

export type OutgoingAttachment = {
  path: string;
  type: "image" | "file";
  name: string;
  size: number;
};

type Props = {
  disabled?: boolean;
  onSend: (
    text: string,
    attachment: OutgoingAttachment | null
  ) => Promise<void> | void;
};

export default function Composer({ disabled, onSend }: Props) {
  const [text, setText] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [sending, setSending] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  function onPickFile(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] ?? null;
    setFile(f);
    setErr(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    if (f && f.type.startsWith("image/")) {
      setPreviewUrl(URL.createObjectURL(f));
    } else {
      setPreviewUrl(null);
    }
    // reset input biar bisa pilih file sama lagi kalau dibatalin
    e.target.value = "";
  }

  function clearFile() {
    setFile(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
  }

  async function handleSend() {
    if (sending || uploading || disabled) return;
    const content = text.trim();
    if (!content && !file) return;
    setErr(null);

    let attachment: OutgoingAttachment | null = null;
    if (file) {
      setUploading(true);
      try {
        const fd = new FormData();
        fd.append("file", file);
        const r = await fetch("/api/upload", { method: "POST", body: fd });
        const d = await r.json();
        if (!d.success) {
          setErr(d.message || "Upload gagal");
          setUploading(false);
          return;
        }
        attachment = {
          path: d.path,
          type: d.type,
          name: d.name,
          size: d.size,
        };
      } catch {
        setErr("Upload gagal");
        setUploading(false);
        return;
      }
      setUploading(false);
    }

    setSending(true);
    try {
      await onSend(content, attachment);
      setText("");
      clearFile();
    } catch (e: any) {
      setErr(e?.message || "Gagal kirim");
    } finally {
      setSending(false);
    }
  }

  const busy = disabled || uploading || sending;

  return (
    <div className="bg-[#f0f2f5] border-t border-black/5 px-3 py-2">
      {file && (
        <div className="mb-2 bg-white rounded-xl p-2 flex items-center gap-3 shadow-sm">
          {previewUrl ? (
            <img src={previewUrl} alt="" className="w-14 h-14 rounded-md object-cover" />
          ) : (
            <div className="w-14 h-14 rounded-md bg-gray-100 flex items-center justify-center text-gray-500">
              📎
            </div>
          )}
          <div className="flex-1 min-w-0">
            <div className="text-sm truncate">{file.name}</div>
            <div className="text-xs text-gray-500">{formatBytes(file.size)}</div>
          </div>
          <button
            type="button"
            onClick={clearFile}
            className="text-gray-400 hover:text-red-500 px-2"
            title="Batal"
          >
            ✕
          </button>
        </div>
      )}
      {err && (
        <div className="mb-2 text-xs text-red-600 bg-red-50 rounded px-2 py-1">{err}</div>
      )}
      <div className="flex items-end gap-2">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          className="w-10 h-10 shrink-0 rounded-full hover:bg-black/5 flex items-center justify-center text-gray-500 disabled:opacity-40"
          title="Lampirkan"
          aria-label="Lampirkan"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66L9.42 17.4a2 2 0 01-2.83-2.83l8.49-8.49" />
          </svg>
        </button>
        <input
          ref={fileRef}
          type="file"
          hidden
          onChange={onPickFile}
          accept="image/*,application/pdf,.doc,.docx,.xls,.xlsx,.ppt,.pptx,.txt,.zip,.rar"
        />
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.shiftKey) {
              e.preventDefault();
              handleSend();
            }
          }}
          placeholder="Ketik pesan"
          rows={1}
          disabled={busy}
          className="flex-1 bg-white rounded-2xl px-4 py-2 text-sm outline-none resize-none max-h-32 min-h-[40px] shadow-sm disabled:opacity-60"
        />
        <button
          type="button"
          onClick={handleSend}
          disabled={busy || (!text.trim() && !file)}
          className="w-10 h-10 shrink-0 rounded-full bg-[#008069] text-white flex items-center justify-center hover:bg-[#006e5a] disabled:opacity-40"
          title="Kirim"
          aria-label="Kirim"
        >
          {uploading ? (
            <span className="inline-block w-4 h-4 border-2 border-white border-t-transparent rounded-full animate-spin" />
          ) : (
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <path d="M2.01 21L23 12 2.01 3 2 10l15 2-15 2z" />
            </svg>
          )}
        </button>
      </div>
    </div>
  );
}
