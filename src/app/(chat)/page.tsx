export default function Page() {
  return (
    <div className="flex-1 flex flex-col items-center justify-center bg-[#f0f2f5] text-gray-500 p-8 text-center">
      <div className="w-24 h-24 rounded-full bg-[#008069]/10 flex items-center justify-center mb-6">
        <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#008069" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
          <path d="M21 15a2 2 0 01-2 2H7l-4 4V5a2 2 0 012-2h14a2 2 0 012 2z" />
        </svg>
      </div>
      <div className="text-xl font-light text-gray-700 mb-2">Solit Chat</div>
      <div className="text-sm max-w-sm">
        Pilih percakapan di sebelah kiri, atau klik ikon chat/grup di atas untuk mulai percakapan baru.
      </div>
    </div>
  );
}
