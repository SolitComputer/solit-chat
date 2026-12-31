"use client";
// Daftar pertanyaan di pinggir kanan chat Mira: garis kecil → arahkan mouse / tap → daftar
// pertanyaan → klik → chat loncat ke situ. Hanya membaca pesan yang sudah dimuat di layar.
import { useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { useBackCapture } from "@/lib/useBackCapture";
import { isTouchDeviceNow } from "@/lib/useIsTouch";

type Pesan = { id: string; role: string; content: string };
type Props = {
  pesan: Pesan[];
  scrollerRef: RefObject<HTMLDivElement | null>;
  onPilih: (id: string) => void;
};

const MAKS_GARIS = 12; // garis yang tampil saat tertutup; daftar lengkapnya ada saat dibuka
const BATAS_ATAS = 80; // px dari atas area chat: pertanyaan di atas batas ini = yang sedang dibaca

export default function MiraDaftarTanya({ pesan, scrollerRef, onPilih }: Props) {
  const [buka, setBuka] = useState(false);
  const [aktif, setAktif] = useState<string | null>(null);
  const wadahRef = useRef<HTMLDivElement>(null);
  const daftarRef = useRef<HTMLDivElement>(null);
  // Baru diklik → tetap ditandai sampai orangnya menggulir sendiri (pertanyaan paling
  // bawah tidak selalu bisa naik sampai ke atas layar).
  const dipilihRef = useRef(false);

  const tanya = useMemo(
    () =>
      pesan
        .filter((p) => p.role === "user")
        .map((p) => ({
          id: p.id,
          teks: (p.content ?? "").replace(/\*\*/g, "").replace(/\s+/g, " ").trim().slice(0, 120) || "📎 Lampiran",
        })),
    [pesan]
  );

  // Tandai pertanyaan yang jawabannya sedang dibaca.
  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || tanya.length === 0) return;
    let frame = 0;
    const hitung = () => {
      frame = 0;
      if (dipilihRef.current) return;
      const diBawah = scroller.scrollHeight - scroller.scrollTop - scroller.clientHeight < 8;
      const batas = scroller.getBoundingClientRect().top + BATAS_ATAS;
      let i = tanya.length - 1;
      while (!diBawah && i > 0) {
        const el = document.getElementById(`mira-msg-${tanya[i].id}`);
        if (el && el.getBoundingClientRect().top <= batas) break;
        i--;
      }
      setAktif(tanya[i].id);
    };
    const jadwalkan = () => {
      if (!frame) frame = requestAnimationFrame(hitung);
    };
    const gulirSendiri = () => {
      dipilihRef.current = false;
    };
    dipilihRef.current = false;
    jadwalkan();
    scroller.addEventListener("scroll", jadwalkan, { passive: true });
    scroller.addEventListener("wheel", gulirSendiri, { passive: true });
    scroller.addEventListener("pointerdown", gulirSendiri);
    return () => {
      cancelAnimationFrame(frame);
      scroller.removeEventListener("scroll", jadwalkan);
      scroller.removeEventListener("wheel", gulirSendiri);
      scroller.removeEventListener("pointerdown", gulirSendiri);
    };
  }, [tanya, scrollerRef]);

  // Esc / tombol kembali Android cuma menutup daftar, tidak ikut keluar dari chat.
  useBackCapture(buka, () => setBuka(false));

  // Saat dibuka: pertanyaan aktif langsung kelihatan. Klik di luar = tutup.
  useEffect(() => {
    if (!buka) return;
    const daftar = daftarRef.current;
    const el = daftar?.querySelector<HTMLElement>("[aria-current]");
    if (daftar && el) daftar.scrollTop = el.offsetTop - daftar.clientHeight / 2;
    const klik = (e: PointerEvent) => {
      if (!wadahRef.current?.contains(e.target as Node)) setBuka(false);
    };
    document.addEventListener("pointerdown", klik);
    return () => document.removeEventListener("pointerdown", klik);
  }, [buka]);

  if (tanya.length < 2) return null;

  function pilih(id: string) {
    dipilihRef.current = true;
    setAktif(id);
    onPilih(id);
    if (isTouchDeviceNow()) setBuka(false);
  }

  const posisi = Math.max(0, tanya.findIndex((t) => t.id === aktif));
  const mulai = Math.max(0, Math.min(posisi - MAKS_GARIS / 2, tanya.length - MAKS_GARIS));
  const garis = (nyala: boolean) =>
    `h-[3px] shrink-0 rounded-full transition-all ${nyala ? "w-3 bg-[color:var(--brand-600)]" : "w-2 bg-slate-300"}`;

  return (
    <div
      ref={wadahRef}
      className="absolute right-0 md:right-2 top-1/2 z-20 -translate-y-1/2"
      onPointerEnter={(e) => e.pointerType === "mouse" && setBuka(true)}
      onPointerLeave={(e) => e.pointerType === "mouse" && setBuka(false)}
    >
      {buka ? (
        <nav
          aria-label="Daftar pertanyaan"
          className="mr-1 w-[min(280px,75vw)] rounded-2xl bg-white py-2 shadow-lg ring-1 ring-[color:var(--border-default)]"
        >
          <div ref={daftarRef} className="relative max-h-[50vh] overflow-y-auto overscroll-contain" style={{ scrollbarWidth: "none" }}>
            {tanya.map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => pilih(t.id)}
                aria-current={t.id === aktif ? "true" : undefined}
                title={t.teks}
                className={`flex w-full items-center justify-end gap-2.5 px-3 py-2 text-[13px] transition hover:bg-slate-50 ${
                  t.id === aktif ? "font-semibold text-[color:var(--brand-700)]" : "text-slate-500 hover:text-slate-900"
                }`}
              >
                <span className="truncate">{t.teks}</span>
                <span className="flex w-3 shrink-0 justify-end">
                  <span className={garis(t.id === aktif)} />
                </span>
              </button>
            ))}
          </div>
        </nav>
      ) : (
        <button
          type="button"
          onClick={() => setBuka(true)}
          aria-label="Buka daftar pertanyaan"
          className="flex w-5 flex-col items-end gap-2 py-3 pr-1"
        >
          {tanya.slice(mulai, mulai + MAKS_GARIS).map((t) => (
            <span key={t.id} className={garis(t.id === aktif)} />
          ))}
        </button>
      )}
    </div>
  );
}