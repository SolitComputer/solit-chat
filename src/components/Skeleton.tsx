// Skeleton placeholders — pakai .skeleton (shimmer) dari globals.css.
// Tujuan: ganti teks "Memuat..." yang kaku dengan shimmer halus.
// Nggak ada logic; pure visual.

export function ChatListSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <ul className="divide-y divide-slate-100" aria-busy="true" aria-label="Memuat daftar chat">
      {Array.from({ length: rows }).map((_, i) => (
        <li key={i} className="flex items-center gap-3 px-3 py-2.5">
          <span className="skeleton w-12 h-12 rounded-full shrink-0" />
          <div className="flex-1 min-w-0 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="skeleton h-3.5 w-1/2 rounded" />
              <span className="skeleton h-2.5 w-10 rounded" />
            </div>
            <span className="skeleton h-3 w-3/4 rounded block" />
          </div>
        </li>
      ))}
    </ul>
  );
}

export function MessageListSkeleton({ rows = 5 }: { rows?: number }) {
  // Alternating left/right biar lebih natural.
  return (
    <div className="space-y-3 py-2" aria-busy="true" aria-label="Memuat pesan">
      {Array.from({ length: rows }).map((_, i) => {
        const mine = i % 2 === 1;
        const widths = ["w-40", "w-52", "w-32", "w-56", "w-44", "w-48"];
        const w = widths[i % widths.length];
        return (
          <div key={i} className={`flex ${mine ? "justify-end" : "justify-start"}`}>
            <div className={`flex flex-col gap-1 ${mine ? "items-end" : "items-start"}`}>
              <span
                className={`skeleton h-9 ${w} rounded-2xl ${mine ? "rounded-tr-sm" : "rounded-tl-sm"}`}
              />
              <span className="skeleton h-2 w-14 rounded" />
            </div>
          </div>
        );
      })}
    </div>
  );
}
