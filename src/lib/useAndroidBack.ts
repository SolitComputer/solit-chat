"use client";
import { useEffect, useRef, useState } from "react";
import { usePathname, useRouter } from "next/navigation";

// BATCH 2.3: Tombol back fisik Android di Capacitor WebView.
// Alur baru:
//   1. Dispatch window event "app:back" (preventable). Modal/overlay yg
//      kebuka subscribe & set detail.handled.v = true buat nutup diri →
//      event dikonsumsi di situ.
//   2. Kalau belum ada yg handle:
//      - pathname !== "/" (di ruang chat / halaman lain) → router.push("/").
//      - pathname === "/" → dispatch "app:back-root". Sidebar listen &
//        pindah ke tab Chat (activeTab = 0) kalau belum di tab Chat.
//   3. Kalau masih belum ada yg handle → "tekan sekali lagi untuk keluar"
//      (double-tap 2 detik → App.exitApp()).
//
// Dua channel tetap didengarkan: Capacitor.Plugins.App.addListener("backButton")
// & DOM "backbutton" event — biar robust di versi WebView manapun.

type BackDetail = { handled: { v: boolean } };

export function useAndroidBack() {
  const router = useRouter();
  const pathname = usePathname();

  const pathRef = useRef(pathname ?? "/");
  useEffect(() => {
    pathRef.current = pathname ?? "/";
  }, [pathname]);

  // Toast "tekan sekali lagi untuk keluar" (visual feedback, 2 detik).
  const [exitHint, setExitHint] = useState(false);
  const exitArmRef = useRef(0);
  const hintTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (typeof window === "undefined") return;

    let removed = false;
    let removePlugin: (() => void) | undefined;
    let fireLock = 0;

    function showExitHint() {
      setExitHint(true);
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
      hintTimerRef.current = setTimeout(() => setExitHint(false), 2000);
    }

    function handleBack() {
      // Guard sederhana biar plugin-listener & DOM-listener nggak dobel-run.
      const now = Date.now();
      if (now - fireLock < 500) return;
      fireLock = now;

      // === Fase 1: biarin modal/overlay/search handle ===
      const d1: BackDetail = { handled: { v: false } };
      window.dispatchEvent(new CustomEvent<BackDetail>("app:back", { detail: d1 }));
      if (d1.handled.v) return;

      // === Fase 2: pindah route ===
      const p = pathRef.current;
      if (p && p !== "/") {
        router.push("/");
        return;
      }

      // === Fase 3: di root — biar Sidebar pindah ke tab Chat ===
      const d2: BackDetail = { handled: { v: false } };
      window.dispatchEvent(new CustomEvent<BackDetail>("app:back-root", { detail: d2 }));
      if (d2.handled.v) return;

      // === Fase 4: di tab Chat root — double-tap buat keluar ===
      const t = Date.now();
      if (t - exitArmRef.current < 2000) {
        const Cap = (window as any).Capacitor;
        const App = Cap?.Plugins?.App;
        App?.exitApp?.();
        return;
      }
      exitArmRef.current = t;
      showExitHint();
    }

    // --- Path 1: Plugin modern (Capacitor.Plugins.App.addListener) ---
    function attachPlugin(): boolean {
      const Cap = (window as any).Capacitor;
      if (!Cap?.isNativePlatform?.()) return false;
      const App = Cap.Plugins?.App;
      if (!App?.addListener) return false;

      const handle = App.addListener("backButton", handleBack);
      Promise.resolve(handle)
        .then((h: any) => {
          if (removed) {
            h?.remove?.();
            return;
          }
          removePlugin = () => h?.remove?.();
        })
        .catch(() => { /* silent */ });
      return true;
    }

    // --- Path 2: DOM "backbutton" (lowercase, legacy/compat) ---
    const domHandler = (e: Event) => {
      e.preventDefault?.();
      handleBack();
    };
    document.addEventListener("backbutton", domHandler);

    // Plugin tidak selalu siap tepat saat mount — retry sebentar.
    if (!attachPlugin()) {
      let tries = 0;
      const t = setInterval(() => {
        tries += 1;
        if (attachPlugin() || tries > 30) clearInterval(t);
      }, 100);
      return () => {
        removed = true;
        clearInterval(t);
        removePlugin?.();
        document.removeEventListener("backbutton", domHandler);
        if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
      };
    }

    return () => {
      removed = true;
      removePlugin?.();
      document.removeEventListener("backbutton", domHandler);
      if (hintTimerRef.current) clearTimeout(hintTimerRef.current);
    };
  }, [router]);

  return { exitHint };
}
