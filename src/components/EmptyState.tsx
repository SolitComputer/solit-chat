import type { ReactNode } from "react";

type Props = {
  icon?: ReactNode;
  title: string;
  subtitle?: string;
  action?: ReactNode;
  size?: "sm" | "md";
  className?: string;
};

// Reusable empty-state: ikon + judul + subjudul (+ action opsional).
// Dipakai di sidebar (daftar kosong, hasil filter kosong) & dalam room
// (chat belum ada pesan).
export default function EmptyState({
  icon,
  title,
  subtitle,
  action,
  size = "md",
  className = "",
}: Props) {
  const isSm = size === "sm";
  return (
    <div
      className={`flex flex-col items-center justify-center text-center px-6 ${
        isSm ? "py-8" : "py-12"
      } ${className}`}
    >
      {icon && (
        <div
          className={`${
            isSm ? "w-14 h-14" : "w-20 h-20"
          } rounded-2xl bg-gradient-to-br from-[color:var(--brand-100)] to-[color:var(--brand-50)] text-[color:var(--brand-600)] flex items-center justify-center mb-4 shadow-[inset_0_1px_0_rgba(255,255,255,0.8),0_4px_14px_rgba(13,148,136,0.10)] ring-1 ring-[color:var(--brand-100)]`}
        >
          {icon}
        </div>
      )}
      <div
        className={`${
          isSm ? "text-sm" : "text-base"
        } font-semibold text-slate-800`}
      >
        {title}
      </div>
      {subtitle && (
        <div
          className={`${
            isSm ? "text-xs" : "text-sm"
          } text-slate-500 mt-1 max-w-xs leading-relaxed`}
        >
          {subtitle}
        </div>
      )}
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
