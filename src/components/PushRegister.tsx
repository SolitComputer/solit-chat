"use client";
import { useEffect, useRef } from "react";
import { useRouter } from "next/navigation";

// Register FCM token ke server via /api/device-token + handle KLIK notif (deep-link ke chat).
// Akses plugin lewat window.Capacitor.Plugins.PushNotifications — JANGAN
// import @capacitor/push-notifications sebagai dependency web (app di-load remote,
// konsisten sama pola back-button handler).
// Mount cuma di layout yang authenticated — biar POST bawa cookie login.
export default function PushRegister() {
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router; // selalu router terbaru, tapi listener-nya tetap dipasang sekali

  useEffect(() => {
    const w = window as any;
    const Push = w?.Capacitor?.Plugins?.PushNotifications;
    const isNative = w?.Capacitor?.isNativePlatform?.() ?? false;
    if (!isNative || !Push) return;

    let remove: (() => void) | undefined;
    let cancelled = false;

    // Pindah ke chat sesuai data.url dari notif (dipakai pas notif diklik)
    function goToFromData(data: any) {
      const url = data?.url;
      if (typeof url === "string" && url.startsWith("/")) {
        routerRef.current.push(url);
      }
    }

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

        // KLIK notif (app di background / ketutup) → lari ke chat-nya (deep-link ala WA)
        const act = await Push.addListener(
          "pushNotificationActionPerformed",
          (action: any) => {
            goToFromData(action?.notification?.data);
          }
        );

        if (cancelled) {
          reg?.remove?.();
          err?.remove?.();
          act?.remove?.();
          return;
        }
        remove = () => {
          reg?.remove?.();
          err?.remove?.();
          act?.remove?.();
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