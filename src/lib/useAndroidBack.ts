"use client";
import { useEffect } from "react";
import { usePathname, useRouter } from "next/navigation";

// Tombol back Android di dalam WebView Capacitor. Akses lewat global
// Capacitor bridge (JANGAN import @capacitor/app sebagai dependency web —
// app di-load remote, tidak dibundle sama shell APK).
// Logika: di dalam room chat → kembali ke daftar chat. Di root ("/") → exit app.
// Di browser biasa (bukan Capacitor), tidak melakukan apa-apa — back default
// browser tetap jalan.
export function useAndroidBack() {
  const router = useRouter();
  const pathname = usePathname();
  useEffect(() => {
    const Cap = (window as any).Capacitor;
    if (!Cap?.isNativePlatform?.()) return;
    const App = Cap.Plugins?.App;
    if (!App?.addListener) return;
    let remove: (() => void) | undefined;
    const handle = App.addListener("backButton", () => {
      if (pathname && pathname !== "/") {
        router.push("/");
      } else {
        App.exitApp?.();
      }
    });
    Promise.resolve(handle).then((h: any) => {
      remove = () => h?.remove?.();
    });
    return () => {
      remove?.();
    };
  }, [pathname, router]);
}
