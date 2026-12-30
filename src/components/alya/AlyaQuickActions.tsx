const QUICK_ACTIONS = ["Laba rugi bulan ini", "Bandingkan dengan bulan lalu", "Cek kesalahan bulan ini"];

export default function AlyaQuickActions({ onPick }: { onPick: (text: string) => void }) {
  return (
    <div className="flex flex-col items-stretch gap-2 w-full max-w-xs mx-auto">
      {QUICK_ACTIONS.map((label) => (
        <button
          key={label}
          type="button"
          onClick={() => onPick(label)}
          className="rounded-full border border-indigo-500 bg-white px-4 py-2 text-[13.5px] font-medium text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-900/40 active:scale-95 transition"
        >
          {label}
        </button>
      ))}
    </div>
  );
}
