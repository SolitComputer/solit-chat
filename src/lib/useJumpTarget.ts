"use client";
import { useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

// Target "loncat ke pesan" dari pencarian global: URL ?msg=<id>&at=<created_at ISO>.
// Param langsung dibuang dari URL (replaceState) supaya refresh nggak loncat ulang;
// target disimpan di state sampai user balik ke pesan terbaru (clearJump).
export type JumpTarget = { id: string; at: string };

export function useJumpTarget() {
  const searchParams = useSearchParams();
  const [jump, setJump] = useState<JumpTarget | null>(null);

  useEffect(() => {
    const id = searchParams?.get("msg");
    const at = searchParams?.get("at");
    if (!id || !at || Number.isNaN(Date.parse(at))) return;
    setJump({ id, at });
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("msg");
      url.searchParams.delete("at");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    } catch {
      /* silent */
    }
  }, [searchParams]);

  return { jump, clearJump: () => setJump(null) };
}
