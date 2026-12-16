"use client";
import { usePathname } from "next/navigation";
import Sidebar from "@/components/Sidebar";

export default function ChatShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const hasChatOpen = pathname.startsWith("/dm/") || pathname.startsWith("/group/");

  return (
    <div className="flex h-screen bg-slate-100">
      <aside
        className={`${
          hasChatOpen ? "hidden md:flex" : "flex"
        } w-full md:w-[380px] md:min-w-[320px] md:max-w-[420px] flex-col border-r border-slate-200 bg-white`}
      >
        <Sidebar />
      </aside>
      <main
        className={`${
          hasChatOpen ? "flex" : "hidden md:flex"
        } flex-1 flex-col min-w-0`}
      >
        {children}
      </main>
    </div>
  );
}
