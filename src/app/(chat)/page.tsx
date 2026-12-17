export default function Page() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center bg-[color:var(--surface-app)] text-slate-500 p-8 text-center">
      <div className="w-24 h-24 rounded-full bg-gradient-to-br from-[color:var(--brand-600)] to-[color:var(--brand-400)] flex items-center justify-center mb-6 shadow-[var(--sh-md)]">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="white" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
        </svg>
      </div>
      <div className="text-xl font-semibold text-slate-800 mb-2">Solit Chat</div>
      <div className="text-sm max-w-sm text-slate-500">
        Pilih percakapan di sebelah kiri, atau klik ikon chat/grup di atas untuk mulai percakapan baru.
      </div>
    </div>
  );
}
