"use client";
import { useState } from "react";

type Props = {
  onClose: () => void;
  onCreated: (pollId: string) => void;
};

export default function PollModal({ onClose, onCreated }: Props) {
  const [question, setQuestion] = useState("");
  const [options, setOptions] = useState<string[]>(["", ""]);
  const [allowMultiple, setAllowMultiple] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  function setOpt(i: number, v: string) {
    setOptions((prev) => prev.map((x, j) => (j === i ? v : x)));
  }

  function addOpt() {
    if (options.length >= 12) return;
    setOptions((prev) => [...prev, ""]);
  }

  function removeOpt(i: number) {
    if (options.length <= 2) return;
    setOptions((prev) => prev.filter((_, j) => j !== i));
  }

  async function submit() {
    setErr(null);
    const q = question.trim();
    const opts = options.map((o) => o.trim()).filter((o) => o);
    if (!q) return setErr("Pertanyaan wajib diisi");
    if (opts.length < 2) return setErr("Minimal 2 opsi");

    setBusy(true);
    try {
      const r = await fetch("/api/polls", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          question: q,
          options: opts,
          allow_multiple: allowMultiple,
        }),
      });
      const d = await r.json();
      if (!d.success) {
        setErr(d.message || "Gagal");
        return;
      }
      onCreated(d.poll_id);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-xl w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0e7490] text-white px-4 py-3 flex items-center justify-between">
          <div className="font-medium flex items-center gap-2">
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M18 20V10M12 20V4M6 20v-6" />
            </svg>
            Polling
          </div>
          <button type="button" onClick={onClose} className="text-white/90 hover:text-white">
            ✕
          </button>
        </div>
        <div className="p-4 space-y-3 overflow-y-auto">
          <div>
            <label className="block text-xs text-slate-500 mb-1">
              Pertanyaan <span className="text-red-500">*</span>
            </label>
            <input
              autoFocus
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              maxLength={200}
              placeholder="Pertanyaan..."
              className="w-full border rounded-lg px-3 py-2 text-sm outline-none focus:border-[#0e7490]"
            />
          </div>
          <div>
            <label className="block text-xs text-slate-500 mb-1">Opsi</label>
            <div className="space-y-2">
              {options.map((o, i) => (
                <div key={i} className="flex items-center gap-2">
                  <span className="text-xs text-slate-400 w-5 text-right">{i + 1}.</span>
                  <input
                    value={o}
                    onChange={(e) => setOpt(i, e.target.value)}
                    maxLength={100}
                    placeholder={`Opsi ${i + 1}`}
                    className="flex-1 border rounded-lg px-3 py-2 text-sm outline-none focus:border-[#0e7490]"
                  />
                  {options.length > 2 && (
                    <button
                      type="button"
                      onClick={() => removeOpt(i)}
                      className="text-slate-400 hover:text-red-500 w-7"
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
            </div>
            {options.length < 12 && (
              <button
                type="button"
                onClick={addOpt}
                className="mt-2 text-xs text-[#0e7490] font-medium hover:underline"
              >
                + Tambah opsi
              </button>
            )}
          </div>
          <label className="flex items-center gap-2 cursor-pointer">
            <input
              type="checkbox"
              checked={allowMultiple}
              onChange={(e) => setAllowMultiple(e.target.checked)}
              className="w-4 h-4 accent-[#0e7490]"
            />
            <span className="text-sm">Boleh pilih lebih dari satu</span>
          </label>
          {err && (
            <div className="text-sm text-red-600 bg-red-50 rounded px-3 py-2">{err}</div>
          )}
        </div>
        <div className="p-3 border-t flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="px-3 py-1.5 text-sm rounded-md text-slate-700 hover:bg-slate-100"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={busy}
            className="px-4 py-1.5 text-sm rounded-md bg-[#0891b2] hover:bg-[#0e7490] text-white disabled:opacity-40"
          >
            {busy ? "Membuat..." : "Kirim Polling"}
          </button>
        </div>
      </div>
    </div>
  );
}
