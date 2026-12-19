"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Avatar from "@/components/Avatar";
import { useIsTouch } from "@/lib/useIsTouch";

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
  const isTouch = useIsTouch();
  const [media, setMedia] = useState<MediaItem[]>([]);
  const [groups, setGroups] = useState<CommonGroup[]>([]);
  const [bigItem, setBigItem] = useState<MediaItem | null>(null);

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
      className={
        isTouch
          ? "fixed inset-0 z-40 bg-white flex flex-col"
          : "fixed inset-0 z-40 bg-black/40 flex items-center justify-center p-4"
      }
      onClick={isTouch ? undefined : onClose}
    >
      <div
        className={
          isTouch
            ? "bg-white w-full h-full flex flex-col overflow-hidden"
            : "bg-white rounded-xl w-full max-w-md max-h-[85vh] flex flex-col overflow-hidden shadow-2xl"
        }
        onClick={(e) => e.stopPropagation()}
      >
        <div className="bg-[#0e7490] text-white px-4 py-3 flex items-center gap-3">
          {isTouch && (
            <button
              type="button"
              onClick={onClose}
              className="-ml-1 text-white/90 hover:text-white"
              aria-label="Kembali"
            >
              <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                <line x1="19" y1="12" x2="5" y2="12" />
                <polyline points="12 19 5 12 12 5" />
              </svg>
            </button>
          )}
          <div className="font-medium flex-1">Info Kontak</div>
          {!isTouch && (
            <button type="button" onClick={onClose} className="text-white/90 hover:text-white">
              ✕
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto">
          {/* Identitas */}
          <div className="px-4 py-6 flex flex-col items-center bg-slate-100 border-b">
            <Avatar id={userId} name={name} photoUrl={photoUrl} size={96} />
            <div className="mt-3 text-lg font-semibold text-center">{name}</div>
            {role && (
              <span className="mt-1 text-xs font-medium text-[#0e7490] bg-cyan-50 px-2.5 py-0.5 rounded-full">
                {role}
              </span>
            )}
          </div>

          {/* Media */}
          <div className="px-4 py-3 border-b">
            <div className="text-xs font-semibold text-slate-500 mb-2">
              Media{media.length > 0 ? ` · ${media.length}` : ""}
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
          <div className="px-4 py-3">
            <div className="text-xs font-semibold text-slate-500 mb-2">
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
    </div>
  );
}