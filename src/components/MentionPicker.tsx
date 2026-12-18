"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Avatar from "@/components/Avatar";
import type { GroupMember } from "@/components/GroupInfoPanel";

export type MentionPick =
  | { kind: "all" }
  | { kind: "user"; name: string; user_id: string };

type Props = {
  members: GroupMember[];
  query: string;
  meId?: string | null;
  onPick: (p: MentionPick) => void;
  onClose: () => void;
};

// Popup dropdown autocomplete @ — dipanggil oleh Composer. Keyboard nav
// digerakin dari Composer (textarea tetap fokus) lewat method ref, biar
// pengetikan nggak ke-interrupt. Mouse click & tap tetap jalan juga.
export default function MentionPicker({
  members,
  query,
  meId,
  onPick,
  onClose,
}: Props) {
  const [idx, setIdx] = useState(0);
  const containerRef = useRef<HTMLDivElement>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);

  // Daftar + filter: @all paling atas, lalu members yang match name (case-insensitive).
  // Exclude diri sendiri dari list user (nge-tag diri sendiri nggak masuk akal).
  const items = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filteredMembers = members
      .filter((m) => m.user_id !== meId)
      .filter(
        (m) =>
          !q ||
          m.name.toLowerCase().includes(q) ||
          (m.user_role ?? "").toLowerCase().includes(q)
      )
      .slice(0, 50);

    const list: Array<
      | { kind: "all" }
      | { kind: "user"; member: GroupMember }
    > = [];
    // @all muncul kalau query kosong atau prefix cocok ke "all"/"semua"/"everyone".
    const allMatch =
      !q ||
      "all".startsWith(q) ||
      "semua".startsWith(q) ||
      "everyone".startsWith(q);
    if (allMatch) list.push({ kind: "all" });
    filteredMembers.forEach((m) => list.push({ kind: "user", member: m }));
    return list;
  }, [members, query, meId]);

  // Reset highlight tiap query berubah
  useEffect(() => {
    setIdx(0);
  }, [query]);

  // Expose navigasi ke window biar Composer bisa trigger (via custom event).
  // Alternatif yang lebih bersih: ref-handle. Tapi karena Composer sudah ribet
  // dengan state banyak, kita pakai pattern simpel: Composer dispatch event
  // bernama "mention-nav" dari dalam onKeyDown textarea.
  useEffect(() => {
    function onNav(ev: Event) {
      const e = ev as CustomEvent<{ dir: "up" | "down" | "enter" | "escape" }>;
      if (!items.length) {
        if (e.detail.dir === "escape") onClose();
        return;
      }
      if (e.detail.dir === "up") {
        setIdx((i) => (i - 1 + items.length) % items.length);
      } else if (e.detail.dir === "down") {
        setIdx((i) => (i + 1) % items.length);
      } else if (e.detail.dir === "enter") {
        const cur = items[idx];
        if (!cur) return;
        if (cur.kind === "all") onPick({ kind: "all" });
        else
          onPick({
            kind: "user",
            name: cur.member.name,
            user_id: cur.member.user_id,
          });
      } else if (e.detail.dir === "escape") {
        onClose();
      }
    }
    window.addEventListener("mention-nav", onNav as EventListener);
    return () => window.removeEventListener("mention-nav", onNav as EventListener);
  }, [items, idx, onPick, onClose]);

  // Scroll item aktif ke dalam view
  useEffect(() => {
    const el = itemRefs.current[idx];
    el?.scrollIntoView({ block: "nearest" });
  }, [idx]);

  if (items.length === 0) return null;

  return (
    <div
      ref={containerRef}
      className="absolute bottom-full left-0 right-0 mb-2 mx-2 bg-white rounded-xl shadow-[var(--sh-md)] ring-1 ring-[color:var(--border-default)] max-h-64 overflow-y-auto z-30"
      role="listbox"
      aria-label="Pilih anggota untuk di-tag"
    >
      <div className="px-3 py-1.5 text-[11px] font-semibold text-slate-500 border-b border-[color:var(--border-default)] sticky top-0 bg-white">
        Tag anggota
      </div>
      {items.map((it, i) => {
        const active = i === idx;
        if (it.kind === "all") {
          return (
            <button
              key="__all"
              ref={(el) => {
                itemRefs.current[i] = el;
              }}
              type="button"
              onMouseEnter={() => setIdx(i)}
              onClick={() => onPick({ kind: "all" })}
              className={`w-full text-left px-3 py-2 flex items-center gap-3 ${
                active ? "bg-[color:var(--brand-50)]" : "hover:bg-slate-50"
              }`}
              role="option"
              aria-selected={active}
            >
              <div className="w-8 h-8 rounded-full bg-[color:var(--brand-600)] text-white flex items-center justify-center text-[11px] font-bold shrink-0">
                @
              </div>
              <div className="flex-1 min-w-0">
                <div className="text-sm font-semibold text-slate-900">
                  Semua anggota
                </div>
                <div className="text-[11px] text-slate-500">
                  Tag seluruh grup (@all)
                </div>
              </div>
            </button>
          );
        }
        const m = it.member;
        return (
          <button
            key={m.user_id}
            ref={(el) => {
              itemRefs.current[i] = el;
            }}
            type="button"
            onMouseEnter={() => setIdx(i)}
            onClick={() =>
              onPick({ kind: "user", name: m.name, user_id: m.user_id })
            }
            className={`w-full text-left px-3 py-2 flex items-center gap-3 ${
              active ? "bg-[color:var(--brand-50)]" : "hover:bg-slate-50"
            }`}
            role="option"
            aria-selected={active}
          >
            <Avatar
              id={m.user_id}
              name={m.name}
              photoUrl={m.profile_photo_url ?? null}
              size={32}
            />
            <div className="flex-1 min-w-0">
              <div className="text-sm font-medium text-slate-900 truncate">
                {m.name}
              </div>
              <div className="text-[11px] text-slate-500 truncate">
                {m.user_role ?? ""}
              </div>
            </div>
          </button>
        );
      })}
    </div>
  );
}
