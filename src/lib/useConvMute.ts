"use client";
// State "Bisukan notifikasi" 1 percakapan — dipakai menu header DmRoom / GroupRoom.
import { useCallback, useEffect, useState } from "react";
import { broadcastTopic } from "@/lib/realtimeManager";
import { userTopic } from "@/lib/topics";
import type { MuteDuration } from "@/components/MuteModal";

export function isMutedNow(until: string | null | undefined): boolean {
  if (!until) return false;
  const t = Date.parse(until);
  return Number.isFinite(t) && t > Date.now();
}

// Kirim aksi state ke server. Return pesan error (Indonesia) kalau gagal, null kalau sukses.
export async function postConvState(
  peerType: "dm" | "group",
  peerId: string,
  action: string,
  duration?: MuteDuration
): Promise<string | null> {
  try {
    const r = await fetch("/api/conversation-state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ peer_type: peerType, peer_id: peerId, action, duration }),
    });
    const d = await r.json().catch(() => null);
    return d?.success ? null : d?.message || "Gagal menyimpan";
  } catch {
    return "Gagal menyimpan (cek koneksi)";
  }
}

export function useConvMute(peerType: "dm" | "group", peerId: string, me: string | null) {
  const [mutedUntil, setMutedUntil] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setMutedUntil(null);
    fetch(`/api/conversation-state?peer_type=${peerType}&peer_id=${peerId}`)
      .then((r) => r.json())
      .then((d) => {
        if (alive && d?.success) setMutedUntil(isMutedNow(d.state?.muted_until) ? d.state.muted_until : null);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [peerType, peerId]);

  // Sidebar sendiri ikut refresh (ikon 🔕) via sinyal inbox ke diri sendiri.
  const pingSelf = useCallback(() => {
    if (me) void broadcastTopic(userTopic(me), "inbox", { by: me });
  }, [me]);

  const mute = useCallback(
    async (d: MuteDuration) => {
      const err = await postConvState(peerType, peerId, "mute", d);
      if (err) {
        alert(err);
        return;
      }
      const ms = d === "8h" ? 8 * 3600e3 : d === "1w" ? 7 * 86400e3 : null;
      setMutedUntil(ms ? new Date(Date.now() + ms).toISOString() : "9999-12-31T23:59:59.000Z");
      pingSelf();
    },
    [peerType, peerId, pingSelf]
  );

  const unmute = useCallback(async () => {
    const err = await postConvState(peerType, peerId, "unmute");
    if (err) {
      alert(err);
      return;
    }
    setMutedUntil(null);
    pingSelf();
  }, [peerType, peerId, pingSelf]);

  return { muted: isMutedNow(mutedUntil), mutedUntil, mute, unmute };
}
