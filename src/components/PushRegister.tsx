"use client";
import { useEffect } from "react";

// Register FCM token ke server via /api/device-token.
// Akses plugin lewat window.Capacitor.Plugins.PushNotifications — JANGAN
// import @capacitor/push-notifications sebagai dependency web (app di-load remote,
// konsisten sama pola back-button handler).
// Mount cuma di layout yang authenticated — biar POST bawa cookie login.
export default function PushRegister() {
  useEffect(() => {
    const w = window as any;
    const Push = w?.Capacitor?.Plugins?.PushNotifications;
    const isNative = w?.Capacitor?.isNativePlatform?.() ?? false;
    if (!isNative || !Push) return;

    let remove: (() => void) | undefined;
    let cancelled = false;

    (async () => {
      try {
        let perm = await Push.checkPermissions();
        if (perm.receive === "prompt" || perm.receive === "prompt-with-rationale") {
          perm = await Push.requestPermissions();
        }
        if (perm.receive !== "granted") return;
        if (cancelled) return;

        await Push.register();

        const reg = await Push.addListener("registration", async (t: { value: string }) => {
          try {
            await fetch("/api/device-token", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({ token: t.value, platform: "android" }),
            });
          } catch {}
        });

        const err = await Push.addListener("registrationError", (e: any) =>
          console.error("[push] registrationError", e)
        );

        if (cancelled) {
          reg?.remove?.();
          err?.remove?.();
          return;
        }
        remove = () => {
          reg?.remove?.();
          err?.remove?.();
        };
      } catch (e) {
        console.error("[push] setup gagal", e);
      }
    })();

    return () => {
      cancelled = true;
      remove?.();
    };
  }, []);

  return null;
}
