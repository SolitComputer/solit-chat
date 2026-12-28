"use client";
// Dialog hapus pesan ala WhatsApp:
//  - "Hapus untuk semua orang" → hanya kalau SEMUA pesan terpilih boleh dihapus user
//    (pesan sendiri / admin grup) & belum dihapus.
//  - "Hapus untuk saya"        → selalu ada (cuma disembunyikan dari tampilan sendiri).
import { useEffect, useState } from "react";

type Props = {
  count: number;
  canEveryone: boolean;
  onEveryone: () => Promise<void> | void;
  onMe: () => Promise<void> | void;
  onClose: () => void;
};

export default function DeleteMessageDialog({ count, canEveryone, onEveryone, onMe, onClose }: Props) {
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function run(fn: () => Promise<void> | void) {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
      onClose();
    } finally {
      setBusy(false);
    }
  }

  const btn =
    "w-full text-right px-4 py-2.5 text-sm font-medium rounded-lg hover:bg-slate-100 disabled:opacity-50";

  return (
    <div className="fixed inset-0 z-[80] bg-black/40 flex items-center justify-center p-4" onClick={onClose}>
      <div className="bg-white rounded-xl w-full max-w-sm shadow-2xl overflow-hidden" onClick={(e) => e.stopPropagation()}>
        <div className="px-5 pt-5 pb-3">
          <div className="text-[16px] font-semibold text-slate-900">
            {count > 1 ? `Hapus ${count} pesan?` : "Hapus pesan?"}
          </div>
          {!canEveryone && (
            <div className="text-[13px] text-slate-500 mt-1">
              Pesan hanya disembunyikan dari tampilan kamu. Orang lain tetap bisa melihatnya.
            </div>
          )}
        </div>
        <div className="flex flex-col items-end gap-0.5 px-3 pb-3">
          {canEveryone && (
            <button type="button" disabled={busy} onClick={() => run(onEveryone)} className={`${btn} text-[#0e7490]`}>
              Hapus untuk semua orang
            </button>
          )}
          <button type="button" disabled={busy} onClick={() => run(onMe)} className={`${btn} text-[#0e7490]`}>
            Hapus untuk saya
          </button>
          <button type="button" disabled={busy} onClick={onClose} className={`${btn} text-slate-600`}>
            Batal
          </button>
        </div>
      </div>
    </div>
  );
}
