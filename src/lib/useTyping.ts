"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { acquireTopic, broadcastTopic } from "@/lib/realtimeManager";

// Indikator "sedang mengetik…" — murni sinyal realtime (client-side broadcast),
// TIDAK disimpan ke DB. Payload: { by, name, typing }.
//
// Pengirim : notify(true) tiap ketik (di-throttle), notify(false) saat kirim / kosong.
// Penerima : simpan daftar pengetik; tiap entri kadaluarsa sendiri setelah EXPIRE_MS
//            kalau tidak ada sinyal lanjutan (mis. lawan nutup app di tengah ngetik).

const SEND_THROTTLE_MS = 2500;
const EXPIRE_MS = 5000;

export type Typer = { id: string; name: string };

export function useTypingIndicator(topic: string | null, me: string | null, myName?: string) {
  const [typers, setTypers] = useState<Typer[]>([]);
  const expiryRef = useRef<Map<string, { name: string; until: number }>>(new Map());
  const lastSentRef = useRef(0);
  const activeRef = useRef(false);

  const sync = useCallback(() => {
    const now = Date.now();
    const map = expiryRef.current;
    for (const [id, v] of map) if (v.until <= now) map.delete(id);
    setTypers(Array.from(map, ([id, v]) => ({ id, name: v.name })));
  }, []);

  // Terima sinyal
  useEffect(() => {
    if (!topic || !me) return;
    expiryRef.current.clear();
    setTypers([]);
    const release = acquireTopic(topic, {
      typing: (p) => {
        const by = typeof p.by === "string" ? p.by : null;
        if (!by || by === me) return;
        if (p.typing === false) expiryRef.current.delete(by);
        else expiryRef.current.set(by, { name: typeof p.name === "string" ? p.name : "", until: Date.now() + EXPIRE_MS });
        sync();
      },
      // Pesan baru masuk → pengirimnya pasti sudah selesai ngetik.
      new: (p) => {
        const by = typeof p.by === "string" ? p.by : null;
        if (by && expiryRef.current.delete(by)) sync();
      },
    });
    const timer = setInterval(() => {
      if (expiryRef.current.size > 0) sync();
    }, 1000);
    return () => {
      clearInterval(timer);
      release();
    };
  }, [topic, me, sync]);

  // Kirim sinyal
  const notify = useCallback(
    (active: boolean) => {
      if (!topic || !me) return;
      const now = Date.now();
      if (active) {
        if (activeRef.current && now - lastSentRef.current < SEND_THROTTLE_MS) return;
        activeRef.current = true;
        lastSentRef.current = now;
        void broadcastTopic(topic, "typing", { by: me, name: myName ?? "", typing: true });
      } else {
        if (!activeRef.current) return;
        activeRef.current = false;
        lastSentRef.current = 0;
        void broadcastTopic(topic, "typing", { by: me, typing: false });
      }
    },
    [topic, me, myName]
  );

  // Pindah chat / unmount → kabari berhenti ngetik.
  useEffect(() => {
    return () => {
      if (activeRef.current && topic && me) {
        activeRef.current = false;
        void broadcastTopic(topic, "typing", { by: me, typing: false });
      }
    };
  }, [topic, me]);

  return { typers, notifyTyping: notify };
}

// Teks subtitle header grup: "Budi sedang mengetik…", "Budi, Ani sedang mengetik…", "3 orang sedang mengetik…"
export function typingLabel(typers: Typer[]): string {
  if (typers.length === 0) return "";
  const first = (n: string) => (n.trim().split(/\s+/)[0] || "Seseorang");
  if (typers.length === 1) return `${first(typers[0].name)} sedang mengetik…`;
  if (typers.length === 2) return `${first(typers[0].name)}, ${first(typers[1].name)} sedang mengetik…`;
  return `${typers.length} orang sedang mengetik…`;
}
