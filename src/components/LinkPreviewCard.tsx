"use client";
// Kartu pratinjau link di bubble (judul, deskripsi, gambar, nama situs).
// Data dari /api/link-preview (server yang ambil halaman — browser nggak nembak situs lain
// selain gambar og:image). Cache level modul → URL sama di banyak bubble cukup 1x fetch.
import { useEffect, useState } from "react";

type Preview = {
  url: string;
  title: string | null;
  description: string | null;
  image: string | null;
  site_name: string | null;
};

const cache = new Map<string, Promise<Preview | null>>();

function loadPreview(url: string): Promise<Preview | null> {
  let p = cache.get(url);
  if (!p) {
    p = fetch(`/api/link-preview?url=${encodeURIComponent(url)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => (d?.success ? ((d.preview as Preview | null) ?? null) : null))
      .catch(() => {
        cache.delete(url); // gagal jaringan → boleh coba lagi nanti
        return null;
      });
    cache.set(url, p);
  }
  return p;
}

type Props = {
  url: string;
  tone: "in" | "out";
  clickable?: boolean; // false saat select mode → jangan buka link
};

export default function LinkPreviewCard({ url, tone, clickable = true }: Props) {
  const [data, setData] = useState<Preview | null>(null);
  const [imgOk, setImgOk] = useState(true);

  useEffect(() => {
    let alive = true;
    setData(null);
    setImgOk(true);
    loadPreview(url).then((p) => {
      if (alive) setData(p);
    });
    return () => {
      alive = false;
    };
  }, [url]);

  if (!data) return null;

  const cardBg = tone === "out" ? "bg-black/15" : "bg-slate-100";
  const titleCls = tone === "out" ? "text-white" : "text-slate-900";
  const subCls = tone === "out" ? "text-white/75" : "text-slate-500";
  return (
    <a
      href={data.url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => {
        e.stopPropagation();
        if (!clickable) e.preventDefault();
      }}
      className={`block w-[280px] max-w-full overflow-hidden rounded-lg ${cardBg} mb-1 -mx-0.5`}
    >
      {data.image && imgOk && (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={data.image}
          alt=""
          loading="lazy"
          referrerPolicy="no-referrer"
          onError={() => setImgOk(false)}
          className="w-full max-h-40 object-cover bg-black/5"
        />
      )}
      <div className="px-2.5 py-2">
        {data.title && <div className={`text-[13.5px] font-semibold leading-snug line-clamp-2 ${titleCls}`}>{data.title}</div>}
        {data.description && <div className={`text-[12px] leading-snug line-clamp-2 mt-0.5 ${subCls}`}>{data.description}</div>}
        {data.site_name && <div className={`text-[11px] mt-1 truncate ${subCls}`}>{data.site_name}</div>}
      </div>
    </a>
  );
}
