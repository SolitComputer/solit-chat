"use client";
import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Avatar from "@/components/Avatar";

type Conv = {
  type: "dm" | "group";
  id: string;
  name: string;
  profile_photo_url?: string | null;
};

type Payload = {
  content: string;
  attachment_url: string | null;
  attachment_type: string | null;
  attachment_name: string | null;
  attachment_size: number | null;
  attachment_duration?: number | null;
  poll_id: string | null;
  // Forwarded info (opsional) — dari openForward di parent room
  is_forwarded?: boolean;
  forwarded_from_user_id?: string | null;
  forwarded_from_name?: string | null;
};

type Props = {
  payloads: Payload[]; // bisa lebih dari 1 kalau forward borongan
  onClose: () => void;
  onDone: () => void;
};

export default function ForwardModal({ payloads, onClose, onDone }: Props) {
  const router = useRouter();
  const [convs, setConvs] = useState<Conv[]>([]);
  const [q, setQ] = useState("");
  const [picked, setPicked] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/conversations")
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setConvs(d.conversations);
      });
  }, []);

  const filtered = useMemo(
    () => convs.filter((c) => c.name.toLowerCase().includes(q.toLowerCase().trim())),
    [convs, q]
  );

  const pickedKeys = Object.keys(picked).filter((k) => picked[k]);

  async function submit() {
    if (pickedKeys.length === 0) return;
    setBusy(true);
    setErr(null);
    // Track tujuan terakhir yang BERHASIL — nanti auto-navigate ke sini (ala WA)
    let lastTarget: { type: string; id: string } | null = null;
    try {
      for (const key of pickedKeys) {
        const [type, id] = key.split(":");
        for (const p of payloads) {
          const body: Record<string, any> = { content: p.content };
          if (p.attachment_url) {
            body.attachment_url = p.attachment_url;
            body.attachment_type = p.attachment_type;
            body.attachment_name = p.attachment_name;
            body.attachment_size = p.attachment_size;
            if (typeof p.attachment_duration === "number")
              body.attachment_duration = p.attachment_duration;
          }
          if (p.poll_id) body.poll_id = p.poll_id;
          // Forwarded info passthrough — biar API bisa simpan "Diteruskan dari {nama}"
          if (p.is_forwarded) {
            body.is_forwarded = true;
            if (p.forwarded_from_user_id) body.forwarded_from_user_id = p.forwarded_from_user_id;
            if (p.forwarded_from_name) body.forwarded_from_name = p.forwarded_from_name;
          }
          if (type === "dm") body.receiver_id = id;
          const url = type === "dm" ? "/api/dm" : `/api/groups/${id}/messages`;
          const r = await fetch(url, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
          const d = await r.json();
          if (!d.success) {
            setErr(d.message || `Gagal ke ${type}:${id}`);
            return;
          }
        }
        // Semua payload untuk target ini sukses → simpan sebagai lastTarget
        lastTarget = { type, id };
      }
      onDone();
      // Auto-navigate ke tujuan terakhir yang sukses (ala WhatsApp)
      // Kalau pilih multi-tujuan, navigate ke yang paling bawah di urutan
      if (lastTarget) {
        const targetUrl =
          lastTarget.type === "dm"
            ? `/dm/${lastTarget.id}`
            : `/group/${lastTarget.id}`;
        router.push(targetUrl);
      }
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
        className="bg-white rounded-xl w-full max-w-md max-h-[80vh] flex flex-col overflow-hidden shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0e7490] text-white px-4 py-3 flex items-center justify-between">
          <div className="font-medium">Teruskan ke...</div>
          <button type="button" onClick={onClose} className="text-white/90 hover:text-white">
            ✕
          </button>
        </div>
        <div className="p-3 border-b">
          <input
            autoFocus
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Cari percakapan..."
            className="w-full bg-slate-100 rounded-lg px-3 py-2 text-sm outline-none"
          />
        </div>
        <div className="flex-1 overflow-y-auto">
          {filtered.length === 0 && (
            <div className="p-4 text-sm text-slate-500 text-center">Tidak ada</div>
          )}
          {filtered.map((c) => {
            const key = `${c.type}:${c.id}`;
            const sel = !!picked[key];
            return (
              <label
                key={key}
                className="flex items-center gap-3 px-4 py-2.5 hover:bg-slate-50 cursor-pointer"
              >
                <input
                  type="checkbox"
                  checked={sel}
                  onChange={(e) => setPicked((p) => ({ ...p, [key]: e.target.checked }))}
                  className="w-4 h-4 accent-[#0e7490]"
                />
                <Avatar
                  id={c.type === "dm" ? c.id : `group:${c.id}`}
                  name={c.name}
                  photoUrl={c.type === "dm" ? c.profile_photo_url ?? null : null}
                  size={36}
                  shape={c.type === "group" ? "square" : "circle"}
                />
                <div className="flex-1 min-w-0">
                  <div className="text-sm font-medium truncate">{c.name}</div>
                  <div className="text-xs text-slate-500">
                    {c.type === "group" ? "Grup" : "DM"}
                  </div>
                </div>
              </label>
            );
          })}
        </div>
        {err && (
          <div className="mx-4 my-2 text-sm text-red-600 bg-red-50 rounded px-3 py-2">{err}</div>
        )}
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
            disabled={busy || pickedKeys.length === 0}
            className="px-4 py-1.5 text-sm rounded-md bg-[#0891b2] hover:bg-[#0e7490] text-white disabled:opacity-40"
          >
            {busy ? "Mengirim..." : `Teruskan (${pickedKeys.length})`}
          </button>
        </div>
      </div>
    </div>
  );
}
