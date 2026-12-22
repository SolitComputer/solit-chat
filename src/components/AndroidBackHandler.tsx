"use client";
import { useAndroidBack } from "@/lib/useAndroidBack";

// BATCH 2.3: AndroidBackHandler sekarang juga render toast kecil
// "tekan sekali lagi untuk keluar" saat user ada di tab Chat root.
export default function AndroidBackHandler() {
  const { exitHint } = useAndroidBack();
  return (
    <div
      className={`md:hidden fixed left-1/2 -translate-x-1/2 bottom-24 z-[9999] pointer-events-none transition-opacity duration-200 ${
        exitHint ? "opacity-100" : "opacity-0"
      }`}
      aria-hidden={!exitHint}
    >
      <div className="bg-slate-900/90 text-white text-[13px] font-medium px-4 py-2 rounded-full shadow-lg">
        Tekan sekali lagi untuk keluar
      </div>
    </div>
  );
}
