"use client";
import { useEffect, useRef } from "react";
import { usePathname, useRouter } from "next/navigation";

// Handle tombol back fisik Android di Capacitor WebView.
// Register listener SEKALI saat mount; pathname terbaru dibaca via ref
// biar nggak ada listener stale yang salah panggil exitApp.
//
// Capacitor di WebView mendispatch dua kanal untuk tombol back — kita
// dengarkan DUANYA biar robust apapun versi/konfig APK-nya:
//   1. `Capacitor.Plugins.App.addListener("backButton", cb)` — modern API.
//   2. `document.addEventListener("backbutton", cb)` — legacy/compat DOM event
//      yang masih dilempar bridge Capacitor. Jalan tanpa perlu import
//      `@capacitor/app` di sisi web (app di-load remote).
//
// Begitu salah satu listener fire, kita panggil `handled.current = true` biar
// yang satunya nggak dobel-trigger di press yang sama.
//
// Logika:
// - pathname !== "/" → kembali ke daftar chat (router.push("/"))
// - pathname === "/" → keluar app (App.exitApp() kalau tersedia)
// - Browser biasa (bukan Capacitor): no-op, back default browser tetap jalan.
export function useAndroidBack() {
  const router = useRouter();
  const pathname = usePathname();

  const pathRef = useRef(pathname ?? "/");
  useEffect(() => {
    pathRef.current = pathname ?? "/";
  }, [pathname]);

  useEffect(() => {
    if (typeof window === "undefined") return;

    let removed = false;
    let removePlugin: (() => void) | undefined;
    let fireLock = 0;

    function handleBack() {
      // Guard sederhana biar plugin-listener & DOM-listener nggak dobel-run
      // dalam satu press yang sama (window 500ms).
      const now = Date.now();
      if (now - fireLock < 500) return;
      fireLock = now;

      const p = pathRef.current;
      const Cap = (window as any).Capacitor;
      const App = Cap?.Plugins?.App;
      if (p && p !== "/") {
        router.push("/");
      } else {
        App?.exitApp?.();
      }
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
        .catch(() => {
          /* silent */
        });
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
      };
    }

    return () => {
      removed = true;
      removePlugin?.();
      document.removeEventListener("backbutton", domHandler);
    };
  }, [router]);
}
