"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import Sidebar from "@/components/Sidebar";

export default function ChatShell({ children }: { children: React.ReactNode }) {
   const pathname = usePathname();
  const router = useRouter();
  // BATCH 3 FIX: `/groups/new` adalah halaman penuh (step pilih anggota +
  // bikin grup). Di mobile dia WAJIB nutupin Sidebar — kalau tidak, sidebar
  // tetep fullscreen dan konten di <main> kesembunyiin (user ngeklik "Grupp
  // Baru" kayak gak nge-trigger apa-apa).
  const hasChatOpen =
    pathname.startsWith("/dm/") ||
    pathname.startsWith("/group/") ||
    pathname.startsWith("/groups/") ||
    pathname === "/mira" ||
    pathname === "/melody" ||
    pathname === "/alya" ||
         pathname === "/pilih-kontak" ||
    pathname === "/berbintang" ||
    pathname.startsWith("/communities");

    // ESC DESKTOP (ala WhatsApp Web): tutup chat yang lagi dibuka.
    useEffect(() => {
      function onKeyDown(e: KeyboardEvent) {
        if (e.key !== "Escape") return;
        if (typeof window === "undefined" || window.innerWidth < 768) return;
        if (!hasChatOpen) return;

        const handled = { v: false };
        window.dispatchEvent(
          new CustomEvent("app:back", { detail: { handled } })
        );

        if (!handled.v) router.push("/");
      }
      window.addEventListener("keydown", onKeyDown);
      return () => window.removeEventListener("keydown", onKeyDown);
    }, [hasChatOpen, router]);

    return (
    <div className="flex h-screen bg-[color:var(--surface-app)]">
      <aside
        className={`${hasChatOpen ? "hidden md:flex" : "flex"
          } w-full md:w-[440px] md:min-w-[400px] md:max-w-[500px] flex-col border-r border-[color:var(--border-default)] bg-white`}
      >
        <Sidebar />
      </aside>
      <main
        className={`${hasChatOpen ? "flex" : "hidden md:flex"
          } flex-1 flex-col min-w-0`}
      >
        {children}
      </main>
    </div>
  );
}
