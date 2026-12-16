"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import Avatar from "@/components/Avatar";
import ContextMenu, { MenuAction, MenuItem } from "@/components/ContextMenu";
import { getSupabaseClient } from "@/lib/supabaseClient";
import { userTopic } from "@/lib/topics";
import { formatConvTime } from "@/lib/format";
import NewChatModal from "@/components/NewChatModal";
import NewGroupModal from "@/components/NewGroupModal";

type Conv = {
  type: "dm" | "group";
  id: string;
  name: string;
  profile_photo_url?: string | null;
  last_message: string;
  last_time: string | null;
  unread_count: number;
  pinned_at?: string | null;
  archived_at?: string | null;
};

type Me = { id: string; name: string; role: string; profile_photo_url?: string | null };

export default function Sidebar() {
  const [me, setMe] = useState<Me | null>(null);
  const [convs, setConvs] = useState<Conv[]>([]);
  const [archivedCount, setArchivedCount] = useState(0);
  const [viewArchived, setViewArchived] = useState(false);
  const [q, setQ] = useState("");
  const [showNewChat, setShowNewChat] = useState(false);
  const [showNewGroup, setShowNewGroup] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [rowMenu, setRowMenu] = useState<{ x: number; y: number; conv: Conv } | null>(null);
  const pathname = usePathname();
  const router = useRouter();
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(`/api/conversations${viewArchived ? "?archived=1" : ""}`);
    const d = await r.json();
    if (d.success) {
      setConvs(d.conversations);
      setArchivedCount(d.archived_count ?? 0);
    }
  }, [viewArchived]);

  useEffect(() => {
    fetch("/api/me")
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setMe(d.user);
      });
  }, []);

  useEffect(() => {
    load();
  }, [load, pathname]);

  useEffect(() => {
    if (!me?.id) return;
    const supabase = getSupabaseClient();
    const ch = supabase
      .channel(userTopic(me.id), { config: { broadcast: { self: true } } })
      .on("broadcast", { event: "inbox" }, () => load())
      .subscribe();
    return () => {
      supabase.removeChannel(ch);
    };
  }, [me?.id, load]);

  const filtered = useMemo(
    () => convs.filter((c) => c.name.toLowerCase().includes(q.toLowerCase().trim())),
    [convs, q]
  );

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    window.location.href = "/login";
  }

  async function updateState(conv: Conv, action: "pin" | "unpin" | "archive" | "unarchive") {
    await fetch("/api/conversation-state", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ peer_type: conv.type, peer_id: conv.id, action }),
    });
    await load();
  }

  function menuItemsFor(c: Conv): MenuItem[] {
    const items: MenuItem[] = [];
    items.push(
      c.pinned_at
        ? { key: "unpin" as MenuAction, label: "Lepas Sematan" }
        : { key: "pin" as MenuAction, label: "Sematkan Chat" }
    );
    items.push(
      c.archived_at
        ? { key: "unarchive" as MenuAction, label: "Keluarkan dari Arsip" }
        : { key: "archive" as MenuAction, label: "Arsipkan", danger: true }
    );
    return items;
  }

  function onRowContextMenu(e: React.MouseEvent, c: Conv) {
    e.preventDefault();
    setRowMenu({ x: e.clientX, y: e.clientY, conv: c });
  }

  function onRowTouchStart(e: React.TouchEvent, c: Conv) {
    const t = e.touches[0];
    const x = t.clientX;
    const y = t.clientY;
    longPressRef.current = setTimeout(() => {
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        try { (navigator as any).vibrate?.(10); } catch { /* noop */ }
      }
      setRowMenu({ x, y, conv: c });
    }, 450);
  }
  function clearLong() {
    if (longPressRef.current) {
      clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  }

  function openRowMenu(e: React.MouseEvent, c: Conv) {
    e.preventDefault();
    e.stopPropagation();
    const target = e.currentTarget as HTMLElement;
    const rect = target.getBoundingClientRect();
    setRowMenu({ x: rect.right, y: rect.bottom, conv: c });
  }

  return (
    <>
      <div className="bg-[#0f172a] text-white px-3 py-2.5 flex items-center gap-2 shadow-sm">
        {me ? (
          <Avatar id={me.id} name={me.name} photoUrl={me.profile_photo_url ?? null} size={40} />
        ) : (
          <div className="w-10 h-10 rounded-full bg-white/10 animate-pulse" />
        )}
        <div className="flex-1 min-w-0">
          <div className="text-sm font-medium truncate">{me?.name ?? "..."}</div>
          <div className="text-[11px] text-cyan-200 truncate">{me?.role ?? ""}</div>
        </div>
        <button
          type="button"
          onClick={() => setShowNewGroup(true)}
          title="Grup Baru"
          className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-white/80"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
            <circle cx="9" cy="7" r="4" />
            <path d="M23 11h-6M20 8v6" />
          </svg>
        </button>
        <button
          type="button"
          onClick={() => setShowNewChat(true)}
          title="Chat Baru"
          className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-white/80"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
          </svg>
        </button>
        <div className="relative">
          <button
            type="button"
            onClick={() => setMenuOpen((x) => !x)}
            title="Menu"
            className="w-9 h-9 rounded-full hover:bg-white/10 flex items-center justify-center text-white/80"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <circle cx="12" cy="5" r="2" />
              <circle cx="12" cy="12" r="2" />
              <circle cx="12" cy="19" r="2" />
            </svg>
          </button>
          {menuOpen && (
            <>
              <div className="fixed inset-0 z-10" onClick={() => setMenuOpen(false)} />
              <div className="absolute right-0 mt-1 w-44 bg-white rounded-md shadow-lg border z-20 overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    setViewArchived((v) => !v);
                  }}
                  className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 text-slate-700"
                >
                  {viewArchived ? "Kembali ke chat" : `Arsip (${archivedCount})`}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setMenuOpen(false);
                    logout();
                  }}
                  className="w-full text-left px-3 py-2 text-sm hover:bg-slate-50 text-red-600"
                >
                  Keluar
                </button>
              </div>
            </>
          )}
        </div>
      </div>

      <div className="px-3 py-2 bg-white border-b border-slate-100">
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder={viewArchived ? "Cari di arsip..." : "Cari atau mulai chat"}
          className="w-full bg-slate-100 rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-[#0e7490]/30"
        />
      </div>

      {viewArchived && (
        <button
          type="button"
          onClick={() => setViewArchived(false)}
          className="w-full text-left bg-amber-50 border-b border-amber-200 px-3 py-2 text-xs text-amber-800 flex items-center gap-2"
        >
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="15 18 9 12 15 6" />
          </svg>
          Terarsip ({archivedCount}) · tap buat kembali
        </button>
      )}

      <nav className="flex-1 overflow-y-auto bg-white">
        {filtered.length === 0 && (
          <div className="p-6 text-center text-sm text-slate-400">
            {viewArchived ? "Arsip kosong." : "Belum ada percakapan."}
          </div>
        )}
        {filtered.map((c) => {
          const href = c.type === "dm" ? `/dm/${c.id}` : `/group/${c.id}`;
          const active = pathname === href;
          return (
            <Link
              key={`${c.type}:${c.id}`}
              href={href}
              onContextMenu={(e) => onRowContextMenu(e, c)}
              onTouchStart={(e) => onRowTouchStart(e, c)}
              onTouchEnd={clearLong}
              onTouchMove={clearLong}
              onTouchCancel={clearLong}
              className={`group relative flex items-center gap-3 px-3 py-2.5 border-b border-slate-100 transition hover:bg-slate-50 ${
                active ? "bg-cyan-50" : ""
              }`}
            >
              <div className="relative">
                <Avatar
                  id={c.type === "dm" ? c.id : `group:${c.id}`}
                  name={c.name}
                  photoUrl={c.type === "dm" ? c.profile_photo_url ?? null : null}
                  size={48}
                  shape={c.type === "group" ? "square" : "circle"}
                />
                {c.type === "group" && (
                  <span className="absolute -bottom-0.5 -right-0.5 w-5 h-5 bg-white rounded-full flex items-center justify-center border border-slate-200 text-[#0e7490]">
                    <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                      <path d="M17 21v-2a4 4 0 00-4-4H5a4 4 0 00-4 4v2" />
                      <circle cx="9" cy="7" r="4" />
                      <path d="M23 21v-2a4 4 0 00-3-3.87" />
                      <path d="M16 3.13a4 4 0 010 7.75" />
                    </svg>
                  </span>
                )}
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-baseline justify-between gap-2">
                  <div className="font-medium text-[15px] truncate flex items-center gap-1">
                    {c.pinned_at && (
                      <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#0e7490" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden>
                        <line x1="12" y1="17" x2="12" y2="22" />
                        <path d="M5 17h14v-1.76a2 2 0 00-1.11-1.79L15 12V7a1 1 0 011-1 2 2 0 00-2-2h-4a2 2 0 00-2 2 1 1 0 011 1v5l-2.89 1.45A2 2 0 005 15.24V17z" />
                      </svg>
                    )}
                    <span className="truncate">{c.name}</span>
                  </div>
                  <div
                    className={`text-[11px] shrink-0 ${
                      c.unread_count > 0 ? "text-[#0e7490] font-medium" : "text-slate-400"
                    }`}
                  >
                    {formatConvTime(c.last_time)}
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2 mt-0.5">
                  <div className="text-[13px] text-slate-500 truncate">
                    {c.last_message || "—"}
                  </div>
                  {c.unread_count > 0 && (
                    <span className="bg-[#06b6d4] text-white text-[11px] font-semibold min-w-[20px] h-5 px-1.5 rounded-full flex items-center justify-center shrink-0 shadow-sm">
                      {c.unread_count > 99 ? "99+" : c.unread_count}
                    </span>
                  )}
                </div>
              </div>

              {/* Chevron ⋮ (hover-only di desktop) */}
              <button
                type="button"
                onClick={(e) => openRowMenu(e, c)}
                className="opacity-0 group-hover:opacity-100 transition w-7 h-7 rounded-full bg-white/70 hover:bg-white shadow-sm flex items-center justify-center text-slate-500 absolute right-2 top-1/2 -translate-y-1/2"
                title="Opsi"
                aria-label="Opsi"
              >
                <svg width="14" height="14" viewBox="0 0 24 24" fill="currentColor">
                  <circle cx="12" cy="5" r="2" />
                  <circle cx="12" cy="12" r="2" />
                  <circle cx="12" cy="19" r="2" />
                </svg>
              </button>
            </Link>
          );
        })}
        {!viewArchived && archivedCount > 0 && (
          <button
            type="button"
            onClick={() => setViewArchived(true)}
            className="w-full text-left px-4 py-3 text-sm text-slate-600 hover:bg-slate-50 border-t border-slate-100 flex items-center gap-2"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <polyline points="21 8 21 21 3 21 3 8" />
              <rect x="1" y="3" width="22" height="5" />
              <line x1="10" y1="12" x2="14" y2="12" />
            </svg>
            Terarsip ({archivedCount})
          </button>
        )}
      </nav>

      {rowMenu && (
        <ContextMenu
          x={rowMenu.x}
          y={rowMenu.y}
          items={menuItemsFor(rowMenu.conv)}
          onPick={(a) => {
            if (a === "pin" || a === "unpin" || a === "archive" || a === "unarchive") {
              updateState(rowMenu.conv, a);
            }
          }}
          onClose={() => setRowMenu(null)}
        />
      )}

      {showNewChat && (
        <NewChatModal
          onClose={() => setShowNewChat(false)}
          onPick={(uid) => {
            setShowNewChat(false);
            router.push(`/dm/${uid}`);
          }}
        />
      )}
      {showNewGroup && (
        <NewGroupModal
          onClose={() => setShowNewGroup(false)}
          onCreated={(gid) => {
            setShowNewGroup(false);
            load();
            router.push(`/group/${gid}`);
          }}
        />
      )}
    </>
  );
}
