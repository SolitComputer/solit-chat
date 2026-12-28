"use client";

export type SelectAction =
  | "reply"
  | "copy"
  | "forward"
  | "pin"
  | "unpin"
  | "edit"
  | "info"
  | "star"
  | "unstar"
  | "delete";

type Props = {
  count: number;
  canReply: boolean; // 1 dipilih
  canCopy: boolean; // 1 dipilih + ada content
  canEdit: boolean; // 1 dipilih + mine + no attachment/poll + !deleted
  canDelete: boolean; // semua mine (atau admin grup)
  canInfo?: boolean; // 1 dipilih + pesan sendiri (grup) → lihat "Dibaca oleh"
  pinLabel: "pin" | "unpin" | null; // 1 dipilih → "pin"/"unpin"; else null
  starLabel?: "star" | "unstar" | null; // semua terpilih berbintang → "unstar", selain itu "star"
  onAction: (a: SelectAction) => void;
  onCancel: () => void;
};

export default function MobileSelectBar({
  count,
  canReply,
  canCopy,
  canEdit,
  canDelete,
  canInfo,
  pinLabel,
  starLabel,
  onAction,
  onCancel,
}: Props) {
  return (
    <div className="bg-white text-slate-900 px-3 py-2 flex items-center gap-1 shrink-0 border-b border-[color:var(--border-default)]">
      <button
        type="button"
        onClick={onCancel}
        className="w-9 h-9 rounded-full hover:bg-slate-100 text-slate-500 hover:text-slate-900 flex items-center justify-center"
        title="Batal"
        aria-label="Batal"
      >
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
          <line x1="18" y1="6" x2="6" y2="18" />
          <line x1="6" y1="6" x2="18" y2="18" />
        </svg>
      </button>
      <div className="text-[15px] font-semibold text-slate-900 flex-1 min-w-0 truncate">
        {count} dipilih
      </div>

      {canReply && (
        <IconBtn label="Balas" onClick={() => onAction("reply")}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="9 17 4 12 9 7" />
            <path d="M20 18v-2a4 4 0 00-4-4H4" />
          </svg>
        </IconBtn>
      )}
      {canCopy && (
        <IconBtn label="Salin" onClick={() => onAction("copy")}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <rect x="9" y="9" width="13" height="13" rx="2" ry="2" />
            <path d="M5 15H4a2 2 0 01-2-2V4a2 2 0 012-2h9a2 2 0 012 2v1" />
          </svg>
        </IconBtn>
      )}
      <IconBtn label="Teruskan" onClick={() => onAction("forward")}>
        <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <polyline points="15 17 20 12 15 7" />
          <path d="M4 18v-2a4 4 0 014-4h12" />
        </svg>
      </IconBtn>
      {pinLabel && (
        <IconBtn
          label={pinLabel === "pin" ? "Pin" : "Lepas Pin"}
          onClick={() => onAction(pinLabel)}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <line x1="12" y1="17" x2="12" y2="22" />
            <path d="M5 17h14v-1.76a2 2 0 00-1.11-1.79L15 12V7a1 1 0 011-1 2 2 0 00-2-2h-4a2 2 0 00-2 2 1 1 0 011 1v5l-2.89 1.45A2 2 0 005 15.24V17z" />
          </svg>
        </IconBtn>
      )}
      {starLabel && (
        <IconBtn
          label={starLabel === "star" ? "Beri bintang" : "Hapus bintang"}
          onClick={() => onAction(starLabel)}
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill={starLabel === "unstar" ? "currentColor" : "none"} stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
          </svg>
        </IconBtn>
      )}
      {canEdit && (
        <IconBtn label="Edit" onClick={() => onAction("edit")}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <path d="M12 20h9" />
            <path d="M16.5 3.5a2.121 2.121 0 013 3L7 19l-4 1 1-4 12.5-12.5z" />
          </svg>
        </IconBtn>
      )}
      {canInfo && (
        <IconBtn label="Info" onClick={() => onAction("info")}>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <circle cx="12" cy="12" r="10" />
            <line x1="12" y1="16" x2="12" y2="12" />
            <line x1="12" y1="8" x2="12.01" y2="8" />
          </svg>
        </IconBtn>
      )}
      {canDelete && (
        <IconBtn label="Hapus" onClick={() => onAction("delete")} danger>
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
            <polyline points="3 6 5 6 21 6" />
            <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" />
            <path d="M10 11v6" />
            <path d="M14 11v6" />
          </svg>
        </IconBtn>
      )}
    </div>
  );
}

function IconBtn({
  label,
  onClick,
  danger,
  children,
}: {
  label: string;
  onClick: () => void;
  danger?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-10 h-10 rounded-full flex items-center justify-center shrink-0 hover:bg-slate-100 transition ${
        danger ? "text-red-600" : "text-slate-600 hover:text-slate-900"
      }`}
      title={label}
      aria-label={label}
    >
      {children}
    </button>
  );
}
