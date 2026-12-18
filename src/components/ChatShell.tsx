"use client";
import { usePathname } from "next/navigation";
import Sidebar from "@/components/Sidebar";

export default function ChatShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const hasChatOpen =
    pathname.startsWith("/dm/") ||
    pathname.startsWith("/group/") ||
    pathname === "/mira" ||
    pathname === "/melody";

  return (
    <div className="flex h-screen bg-[color:var(--surface-app)]">
      <aside
        className={`${
          hasChatOpen ? "hidden md:flex" : "flex"
        } w-full md:w-[440px] md:min-w-[400px] md:max-w-[500px] flex-col border-r border-[color:var(--border-default)] bg-white`}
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
