"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Avatar from "@/components/Avatar";
import PhotoViewer from "@/components/PhotoViewer";

type MediaItem = {
  id: string;
  attachment_type: string | null;
  attachment_name: string | null;
  attachment_signed_url?: string | null;
};

type CommonGroup = { id: string; name: string; avatar_url: string | null };

type Props = {
  userId: string;
  name: string;
  role: string;
  photoUrl: string | null;
  onClose: () => void;
};

export default function UserProfilePanel({ userId, name, role, photoUrl, onClose }: Props) {
  const router = useRouter();
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [groups, setGroups] = useState<CommonGroup[]>([]);
  const [bigItem, setBigItem] = useState<MediaItem | null>(null);
  // Foto profil layar penuh (tap foto besar, ala WA).
  const [viewPhoto, setViewPhoto] = useState(false);

  useEffect(() => {
    fetch(`/api/dm/media?with=${userId}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setMedia(d.media);
      })
      .catch(() => {});
    fetch(`/api/dm/common-groups?with=${userId}`)
      .then((r) => r.json())
      .then((d) => {
        if (d.success) setGroups(d.groups);
      })
      .catch(() => {});
  }, [userId]);

  return (
    <div
      className="fixed inset-0 z-40 bg-slate-100 flex flex-col"
      onClick={onClose}
    >
      <div
        className="bg-white w-full h-full md:max-w-2xl md:mx-auto md:shadow-xl flex flex-col overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
         {/* Header minimal ala WA Web — putih, back arrow + judul */}
        <div className="bg-white text-slate-900 px-2 py-2.5 flex items-center gap-3 shrink-0 border-b border-slate-100 min-h-[60px]">
          <button
            type="button"
            onClick={onClose}
            className="w-10 h-10 rounded-full hover:bg-slate-100 text-slate-500 hover:text-slate-900 flex items-center justify-center shrink-0"
            aria-label="Kembali"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
              <line x1="19" y1="12" x2="5" y2="12" />
              <polyline points="12 19 5 12 12 5" />
            </svg>
          </button>
          <div className="text-[15px] font-semibold flex-1">Info Kontak</div>
        </div>

        <div className="flex-1 overflow-y-auto bg-slate-50">
          {/* Identitas ala WA: foto besar bulat + nama + role, lalu row tombol Chat | Voice | Video */}
          <div className="bg-white flex flex-col items-center px-4 pt-8 pb-5 border-b border-slate-100">
            <button
              type="button"
              onClick={() => {
                if (photoUrl) setViewPhoto(true);
              }}
              disabled={!photoUrl}
              className="block rounded-full ring-1 ring-black/5 overflow-hidden shadow-[var(--sh-sm)] disabled:cursor-default enabled:active:scale-[0.98] transition"
              aria-label={photoUrl ? "Lihat foto profil" : name}
              title={photoUrl ? "Lihat foto profil" : undefined}
            >
              <Avatar id={userId} name={name} photoUrl={photoUrl} size={160} />
            </button>
            <div className="mt-4 text-[22px] font-semibold text-center text-slate-900 leading-tight">
              {name}
            </div>
            {role && (
              <span className="mt-1.5 text-[12px] font-medium text-[color:var(--brand-700)] bg-[color:var(--brand-50)] px-3 py-1 rounded-full">
                {role}
              </span>
            )}

            {/* Row 3 tombol aksi — Chat / Voice / Video */}
            <div className="mt-6 flex items-center justify-center gap-7">
              <button
                type="button"
                onClick={() => {
                  onClose();
                  router.push(`/dm/${userId}`);
                }}
                className="flex flex-col items-center gap-1.5 group"
                title="Mulai chat"
              >
                <span className="w-12 h-12 rounded-full bg-[color:var(--brand-50)] text-[color:var(--brand-700)] flex items-center justify-center group-hover:bg-[color:var(--brand-100)] group-active:scale-95 transition">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
                  </svg>
                </span>
                <span className="text-[11px] font-semibold text-[color:var(--brand-700)]">Chat</span>
              </button>
              <button
                type="button"
                onClick={() => alert("Fitur Voice Call belum tersedia")}
                className="flex flex-col items-center gap-1.5 group"
                title="Voice Call (coming soon)"
              >
                <span className="w-12 h-12 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center group-hover:bg-slate-200 group-active:scale-95 transition">
                  <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <path d="M22 16.92v3a2 2 0 01-2.18 2 19.79 19.79 0 01-8.63-3.07 19.5 19.5 0 01-6-6 19.79 19.79 0 01-3.07-8.67A2 2 0 014.11 2h3a2 2 0 012 1.72 12.84 12.84 0 00.7 2.81 2 2 0 01-.45 2.11L8.09 9.91a16 16 0 006 6l1.27-1.27a2 2 0 012.11-.45 12.84 12.84 0 002.81.7A2 2 0 0122 16.92z" />
                  </svg>
                </span>
                <span className="text-[11px] font-medium text-slate-600">Voice</span>
              </button>
              <button
                type="button"
                onClick={() => alert("Fitur Video Call belum tersedia")}
                className="flex flex-col items-center gap-1.5 group"
                title="Video Call (coming soon)"
              >
                <span className="w-12 h-12 rounded-full bg-slate-100 text-slate-600 flex items-center justify-center group-hover:bg-slate-200 group-active:scale-95 transition">
                  <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polygon points="23 7 16 12 23 17 23 7" />
                    <rect x="1" y="5" width="15" height="14" rx="2" ry="2" />
                  </svg>
                </span>
                <span className="text-[11px] font-medium text-slate-600">Video</span>
              </button>
            </div>
          </div>

          {/* About section — role sebagai about sementara */}
          {role && (
            <div className="bg-white mt-2 px-4 py-4 border-b border-slate-100">
              <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-1">About</div>
              <div className="text-[14px] text-slate-700">{role}</div>
            </div>
          )}
          {/* Media */}
          <div className="bg-white mt-2 px-4 py-4 border-b border-slate-100">
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-2">
              Media, links and docs{media.length > 0 ? ` · ${media.length}` : ""}
            </div>
            {media.length === 0 ? (
              <div className="text-sm text-slate-400 py-1">Belum ada media.</div>
            ) : (
              <div className="grid grid-cols-3 gap-1">
                {media.map((m) => (
                  <button
                    key={m.id}
                    type="button"
                    onClick={() => m.attachment_signed_url && setBigItem(m)}
                    className="relative aspect-square rounded-md overflow-hidden bg-slate-200"
                  >
                    {m.attachment_signed_url &&
                      (m.attachment_type === "video" ? (
                        <video src={m.attachment_signed_url} className="w-full h-full object-cover" />
                      ) : (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          src={m.attachment_signed_url}
                          alt={m.attachment_name ?? ""}
                          className="w-full h-full object-cover"
                        />
                      ))}
                    {m.attachment_type === "video" && (
                      <span className="absolute inset-0 flex items-center justify-center text-white drop-shadow">
                        <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor">
                          <path d="M8 5v14l11-7z" />
                        </svg>
                      </span>
                    )}
                  </button>
                ))}
              </div>
            )}
          </div>

          {/* Grup bersama */}
          <div className="bg-white mt-2 px-4 py-4 border-b border-slate-100">
            <div className="text-[11px] font-semibold text-slate-500 uppercase tracking-wide mb-2">
              Grup bersama{groups.length > 0 ? ` · ${groups.length}` : ""}
            </div>
            {groups.length === 0 ? (
              <div className="text-sm text-slate-400 py-1">Tidak ada grup bersama.</div>
            ) : (
              <div className="-mx-1">
                {groups.map((g) => (
                  <button
                    key={g.id}
                    type="button"
                    onClick={() => {
                      onClose();
                      router.push(`/group/${g.id}`);
                    }}
                    className="w-full flex items-center gap-3 px-1 py-2 rounded-lg hover:bg-slate-50 text-left"
                  >
                    <Avatar id={`group:${g.id}`} name={g.name} photoUrl={g.avatar_url} size={40} shape="square" />
                    <span className="text-sm font-medium truncate">{g.name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Lightbox media */}
      {bigItem?.attachment_signed_url && (
        <div
          className="fixed inset-0 z-50 bg-black/90 flex items-center justify-center p-4"
          onClick={() => setBigItem(null)}
        >
          {bigItem.attachment_type === "video" ? (
            <video
              src={bigItem.attachment_signed_url}
              controls
              className="max-h-full max-w-full"
              onClick={(e) => e.stopPropagation()}
            />
          ) : (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={bigItem.attachment_signed_url}
              alt={bigItem.attachment_name ?? ""}
              className="max-h-full max-w-full object-contain"
              onClick={(e) => e.stopPropagation()}
            />
          )}
        </div>
      )}
      {viewPhoto && photoUrl && (
        <PhotoViewer src={photoUrl} title={name} subtitle={role ?? null} onClose={() => setViewPhoto(false)} />
      )}
    </div>
  );
}