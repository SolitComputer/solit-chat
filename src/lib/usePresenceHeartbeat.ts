"use client";
import { useEffect, useRef } from "react";

// BATCH 4a — Heartbeat presence.
// Jalan selama user berada di (chat) app shell. Pasang SEKALI di layout.
// Pola:
//   - Ping saat mount.
//   - Interval tiap 30 detik — TAPI cuma jalan kalau document.visibilityState === "visible".
//   - Pas tab/app "hidden": stop interval (hemat baterai & jaringan).
//   - Pas balik "visible" atau window focus: langsung ping sekali, lalu lanjut interval.
// Identitas user DIAMBIL DARI JWT di server (endpoint pakai withAuth) — hook ini
// cukup fetch tanpa body.
export function usePresenceHeartbeat(enabled: boolean) {
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const inflightRef = useRef(false);

  useEffect(() => {
    if (!enabled) return;
    if (typeof window === "undefined") return;

    async function ping() {
      if (inflightRef.current) return;
      if (document.visibilityState !== "visible") return;
      inflightRef.current = true;
      try {
        await fetch("/api/presence/ping", {
          method: "POST",
          credentials: "same-origin",
        });
      } catch {
        /* jaringan mati / server reboot — tenang aja, nanti interval berikut */
      } finally {
        inflightRef.current = false;
      }
    }

    function startInterval() {
      if (timerRef.current) return;
      timerRef.current = setInterval(ping, 30_000);
    }
    function stopInterval() {
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
    }

    function onVisibility() {
      if (document.visibilityState === "visible") {
        ping();           // langsung refresh last_seen
        startInterval();
      } else {
        stopInterval();   // hidden → berhenti ping
      }
    }
    function onFocus() {
      ping();
      startInterval();
    }

    // Boot
    ping();
    startInterval();

    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("focus", onFocus);

    return () => {
      stopInterval();
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("focus", onFocus);
    };
  }, [enabled]);
}
