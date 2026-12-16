"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

// Supaya tombol back Android balik ke daftar chat, bukan keluar app.
// Pakai History API: push 1 entry fiktif → popstate → router.push("/").
// Cuma aktif di device touch.
export function useMobileBackToHome() {
  const router = useRouter();
  useEffect(() => {
    if (typeof window === "undefined") return;
    const isTouch = window.matchMedia("(pointer: coarse)").matches;
    if (!isTouch) return;

    // Hanya push state jika belum punya marker (menghindari stacking)
    const marker = "__solit_room__";
    const current = window.history.state as Record<string, unknown> | null;
    const already =
      current && typeof current === "object" && marker in (current as object);
    if (!already) {
      window.history.pushState({ [marker]: true }, "");
    }

    const onPop = () => {
      router.push("/");
    };
    window.addEventListener("popstate", onPop);
    return () => {
      window.removeEventListener("popstate", onPop);
    };
  }, [router]);
}
