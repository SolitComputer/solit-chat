"use client";
import { useEffect, useRef, type MutableRefObject } from "react";
import { usePathname, useRouter } from "next/navigation";

type NotifConv = {
  type: "dm" | "group";
  id: string;
  name: string;
  last_message: string;
  unread_count: number;
};

export function useChatNotifications(convs: NotifConv[], enabled: boolean) {
  const pathname = usePathname();
  const router = useRouter();
  const prevRef = useRef<Map<string, number>>(new Map());
  const initRef = useRef(false);
  const audioCtxRef = useRef<AudioContext | null>(null);

  // Minta izin notifikasi sekali di awal.
  useEffect(() => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission === "default") {
      Notification.requestPermission().catch(() => {});
    }
  }, []);

  // Unlock audio pas interaksi pertama (syarat browser buat bisa bunyi).
  useEffect(() => {
    function unlock() {
      try {
        const AC = window.AudioContext || (window as any).webkitAudioContext;
        if (!AC) return;
        if (!audioCtxRef.current) audioCtxRef.current = new AC();
        if (audioCtxRef.current.state === "suspended") {
          audioCtxRef.current.resume().catch(() => {});
        }
      } catch { /* noop */ }
    }
    window.addEventListener("pointerdown", unlock, { once: true });
    return () => window.removeEventListener("pointerdown", unlock);
  }, []);

  // Reset baseline kalau notif dimatikan (mis. lagi buka arsip) → cegah salah bunyi.
  useEffect(() => {
    if (!enabled) {
      initRef.current = false;
      prevRef.current = new Map();
    }
  }, [enabled]);

  // Badge angka di judul tab: (3) Solit Chat
  useEffect(() => {
    if (typeof document === "undefined") return;
    const total = convs.reduce((s, c) => s + (c.unread_count || 0), 0);
    document.title = total > 0 ? `(${total}) Solit Chat` : "Solit Chat";
  }, [convs]);

  // Deteksi pesan masuk (unread naik) → bunyi + system notif.
  useEffect(() => {
    const prev = prevRef.current;
    const next = new Map<string, number>();
    convs.forEach((c) => next.set(`${c.type}:${c.id}`, c.unread_count));

    if (enabled && initRef.current) {
      convs.forEach((c) => {
        const key = `${c.type}:${c.id}`;
        if (c.unread_count > (prev.get(key) ?? 0)) {
          const href = c.type === "dm" ? `/dm/${c.id}` : `/group/${c.id}`;
          const sedangDibuka =
            pathname === href &&
            typeof document !== "undefined" &&
            document.visibilityState === "visible";
          if (!sedangDibuka) {
            playPing(audioCtxRef);
            showNotif(c, href, router);
          }
        }
      });
    }

    prevRef.current = next;
    if (enabled) initRef.current = true;
  }, [convs, enabled, pathname, router]);
}

function playPing(ref: MutableRefObject<AudioContext | null>) {
  try {
    const AC = window.AudioContext || (window as any).webkitAudioContext;
    if (!AC) return;
    if (!ref.current) ref.current = new AC();
    const ctx = ref.current;
    if (ctx.state === "suspended") ctx.resume().catch(() => {});
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g);
    g.connect(ctx.destination);
    o.type = "sine";
    o.frequency.setValueAtTime(880, ctx.currentTime);
    o.frequency.setValueAtTime(1175, ctx.currentTime + 0.12);
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.25, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.35);
    o.start();
    o.stop(ctx.currentTime + 0.35);
  } catch { /* noop */ }
}

function showNotif(
  c: NotifConv,
  href: string,
  router: ReturnType<typeof useRouter>
) {
  try {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission !== "granted") return;
    const n = new Notification(c.name, {
      body: c.last_message || "Pesan baru",
      tag: `${c.type}:${c.id}`,
      silent: true, // bunyi kita handle sendiri lewat playPing
    });
    n.onclick = () => {
      window.focus();
      router.push(href);
      n.close();
    };
  } catch { /* noop */ }
}