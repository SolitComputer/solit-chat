"use client";
// Kartu tampilan lampiran "Lokasi" & "Kontak" di dalam bubble chat.
import { useEffect, useState } from "react";
import Link from "next/link";
import Avatar from "@/components/Avatar";
import MapPreview from "@/components/MapPreview";
import { parseContactId, parseLocation } from "@/lib/shareAttach";

type Tone = "in" | "out";

export function LocationCard({ url, name, tone }: { url: string; name?: string | null; tone: Tone }) {
  const pos = parseLocation(url);
  const cardBg = tone === "out" ? "bg-white/80" : "bg-slate-100";
  if (!pos) {
    return <div className={`${cardBg} rounded-lg px-3 py-2 text-sm text-slate-600`}>📍 Lokasi tidak valid</div>;
  }
  const gmaps = `https://www.google.com/maps?q=${pos.lat},${pos.lng}`;
  return (
    <a
      href={gmaps}
      target="_blank"
      rel="noopener noreferrer"
      className={`block w-[260px] max-w-full overflow-hidden rounded-lg ${cardBg} -mx-0.5 mb-1 text-slate-800`}
      title="Buka di Google Maps"
    >
      <MapPreview lat={pos.lat} lng={pos.lng} height={130} />
      <div className="px-2.5 py-2">
        <div className="text-sm font-medium truncate">📍 {name && name.trim() ? name : "Lokasi"}</div>
        <div className="text-[11px] text-slate-500">
          {pos.lat.toFixed(5)}, {pos.lng.toFixed(5)} · Buka di Google Maps
        </div>
      </div>
    </a>
  );
}

type UserLite = { id: string; name: string; role: string; profile_photo_url: string | null };
// Cache daftar karyawan level modul — banyak kartu kontak cukup 1x fetch.
let usersPromise: Promise<UserLite[]> | null = null;
function loadUsers(): Promise<UserLite[]> {
  if (!usersPromise) {
    usersPromise = fetch("/api/users")
      .then((r) => r.json())
      .then((d) => (d?.success && Array.isArray(d.users) ? (d.users as UserLite[]) : []))
      .catch(() => {
        usersPromise = null; // gagal → boleh coba lagi lain kali
        return [];
      });
  }
  return usersPromise;
}

export function ContactCard({ url, name, tone }: { url: string; name?: string | null; tone: Tone }) {
  const id = parseContactId(url);
  const [info, setInfo] = useState<UserLite | null>(null);
  useEffect(() => {
    if (!id) return;
    let alive = true;
    loadUsers().then((list) => {
      if (alive) setInfo(list.find((u) => u.id === id) ?? null);
    });
    return () => {
      alive = false;
    };
  }, [id]);

  const display = info?.name ?? (name && name.trim() ? name : "Karyawan");
  const cardBg = tone === "out" ? "bg-white/80" : "bg-slate-100";
  return (
    <div className={`w-[240px] max-w-full rounded-lg ${cardBg} -mx-0.5 mb-1 overflow-hidden text-slate-800`}>
      <div className="flex items-center gap-3 px-3 py-2.5">
        <Avatar id={id ?? display} name={display} photoUrl={info?.profile_photo_url ?? null} size={40} />
        <div className="min-w-0 flex-1">
          <div className="text-sm font-semibold truncate">{display}</div>
          <div className="text-[11px] text-slate-500 truncate">{info?.role ? info.role : "Kontak"}</div>
        </div>
      </div>
      {id && (
        <Link
          href={`/dm/${id}`}
          className="block border-t border-black/10 text-center text-[13px] font-medium py-2 text-[color:var(--brand-600)] hover:bg-black/5"
        >
          Kirim Pesan
        </Link>
      )}
    </div>
  );
}
