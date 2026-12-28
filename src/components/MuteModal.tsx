"use client";
// Pilih durasi "Bisukan notifikasi" (ala WhatsApp): 8 jam / 1 minggu / Selalu.
import { useEffect, useState } from "react";

export type MuteDuration = "8h" | "1w" | "always";

const OPTIONS: { key: MuteDuration; label: string }[] = [
  { key: "8h", label: "8 jam" },
  { key: "1w", label: "1 minggu" },
  { key: "always", label: "Selalu" },
];

type Props = {
  count?: number; // >1 = bisukan banyak chat sekaligus (mode pilih)
  onPick: (d: MuteDuration) => Promise<void> | void;
  onClose: () => void;
};

export default function MuteModal({ count = 1, onPick, onClose }: Props) {
  const [choice, setChoice] = useState<MuteDuration>("8h");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function submit() {
    setBusy(true);
    try {
      await onPick(choice);
      onClose();
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[80] bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-xl w-full max-w-sm shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="px-5 pt-5 pb-2">
          <div className="text-[16px] font-semibold text-slate-900">
            {count > 1 ? `Bisukan notifikasi ${count} chat?` : "Bisukan notifikasi?"}
          </div>
          <div className="text-[13px] text-slate-500 mt-1">
            Pesan tetap masuk, tapi kamu tidak akan dapat notifikasi. Di grup, kamu tetap dikabari kalau di-@mention.
          </div>
        </div>
        <div className="px-3 py-2">
          {OPTIONS.map((o) => (
            <label key={o.key} className="flex items-center gap-3 px-2 py-2.5 rounded-lg hover:bg-slate-50 cursor-pointer">
              <input
                type="radio"
                name="mute-duration"
                checked={choice === o.key}
                onChange={() => setChoice(o.key)}
                className="accent-[#0e7490] w-4 h-4"
              />
              <span className="text-sm text-slate-800">{o.label}</span>
            </label>
          ))}
        </div>
        <div className="flex justify-end gap-2 px-5 pb-4">
          <button type="button" onClick={onClose} className="px-4 py-2 text-sm rounded-lg text-slate-600 hover:bg-slate-100">
            Batal
          </button>
          <button
            type="button"
            onClick={submit}
            disabled={busy}
            className="px-4 py-2 text-sm rounded-lg bg-[#0e7490] text-white font-medium hover:opacity-90 disabled:opacity-50"
          >
            {busy ? "Menyimpan..." : "Bisukan"}
          </button>
        </div>
      </div>
    </div>
  );
}
