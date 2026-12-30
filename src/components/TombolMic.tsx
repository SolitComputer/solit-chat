"use client";
// Tombol mic: ngomong → jadi tulisan di kolom chat. TIDAK mengirim apa pun; pemakai
// membaca dan mengirim sendiri. Memakai pengenal suara bawaan browser (Chrome): gratis,
// tanpa kunci API. Di HP atau browser yang tidak mendukung tombolnya tidak muncul
// (di HP pakai mic keyboard; WebView Android memang tidak punya fitur ini).
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { useIsTouch } from "@/lib/useIsTouch";

type HasilSuara = { results: ArrayLike<ArrayLike<{ transcript: string }>> };
type PengenalSuara = {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  onresult: ((e: HasilSuara) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};
type JendelaSuara = Window & {
  SpeechRecognition?: new () => PengenalSuara;
  webkitSpeechRecognition?: new () => PengenalSuara;
};

const PESAN_ERROR: Record<string, string> = {
  "not-allowed": "Izin mikrofon ditolak. Klik ikon di kiri alamat web, lalu izinkan Mikrofon.",
  "service-not-allowed": "Browser ini memblokir pengenal suara. Coba pakai Google Chrome.",
  "audio-capture": "Mikrofon tidak ditemukan. Cek mikrofon laptopmu.",
  "no-speech": "Suaranya tidak terdengar. Coba lagi lebih dekat ke mikrofon.",
  network: "Pengenal suara tidak bisa dihubungi. Cek internet, atau pakai Google Chrome.",
  "language-not-supported": "Browser ini belum mendukung suara bahasa Indonesia. Coba pakai Google Chrome.",
};

type Props = {
  value: string;
  onChange: (teks: string) => void;
  disabled?: boolean;
  onMulai?: () => void; // mis. fokus ke kolom chat supaya hasilnya bisa langsung diedit
};

export default function TombolMic({ value, onChange, disabled = false, onMulai }: Props) {
  const layarSentuh = useIsTouch();
  // Dicek setelah tampil supaya HTML dari server dan browser sama.
  const [didukung, setDidukung] = useState(false);
  const [mendengar, setMendengar] = useState(false);
  const recRef = useRef<PengenalSuara | null>(null);
  // Semua teks yang ditulis mic di sesi ini → kalau isi kolom bukan salah satunya, berarti diketik orang.
  const ditulisRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    const w = window as JendelaSuara;
    setDidukung(Boolean(w.SpeechRecognition ?? w.webkitSpeechRecognition));
  }, []);

  // Hentikan dan abaikan hasil yang datang belakangan.
  const batalkan = useCallback(() => {
    const rec = recRef.current;
    recRef.current = null;
    setMendengar(false);
    rec?.abort();
  }, []);

  useEffect(() => batalkan, [batalkan]);

  // Pesan sedang dikirim, atau pemakai mengetik sendiri → mic berhenti, ketikannya tidak ditimpa.
  useEffect(() => {
    if (mendengar && (disabled || !ditulisRef.current.has(value))) batalkan();
  }, [mendengar, disabled, value, batalkan]);

  function mulai() {
    const w = window as JendelaSuara;
    const Pengenal = w.SpeechRecognition ?? w.webkitSpeechRecognition;
    if (!Pengenal) return;
    const rec = new Pengenal();
    rec.lang = "id-ID";
    rec.continuous = true;
    rec.interimResults = true;

    const awal = value.trimEnd(); // yang sudah diketik tetap ada; suara menyambung di belakangnya
    ditulisRef.current = new Set([value]);

    rec.onresult = (e) => {
      if (recRef.current !== rec) return;
      const ucapan = Array.from(e.results, (r) => r[0].transcript.trim())
        .filter(Boolean)
        .join(" ");
      const teks = awal && ucapan ? `${awal} ${ucapan}` : awal || ucapan;
      ditulisRef.current.add(teks);
      onChange(teks);
    };
    rec.onerror = (e) => {
      if (recRef.current !== rec || e.error === "aborted") return;
      toast.error(PESAN_ERROR[e.error] ?? "Pengenal suara bermasalah. Coba lagi ya.");
    };
    rec.onend = () => {
      if (recRef.current !== rec) return;
      recRef.current = null;
      setMendengar(false);
    };

    recRef.current = rec;
    try {
      rec.start();
      setMendengar(true);
      onMulai?.();
    } catch {
      recRef.current = null;
      toast.error("Pengenal suara bermasalah. Coba lagi ya.");
    }
  }

  if (!didukung || layarSentuh) return null;

  const label = mendengar ? "Berhenti mendengarkan" : "Ngomong jadi tulisan (bukan voice note)";
  return (
    <button
      type="button"
      onClick={() => (mendengar ? recRef.current?.stop() : mulai())}
      disabled={disabled}
      aria-pressed={mendengar}
      aria-label={label}
      title={label}
      className={`w-11 h-11 shrink-0 rounded-full flex items-center justify-center transition disabled:opacity-40 ${
        mendengar ? "bg-red-500 text-white animate-pulse" : "text-slate-500 hover:bg-slate-100 hover:text-slate-700"
      }`}
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
        {/* gelombang suara → huruf A. Sengaja bukan gambar mic supaya tidak dikira voice note */}
        <path d="M2 10v4M5.5 7v10M9 10v4" />
        <path d="M12.5 18 17 6l4.5 12M14 14h6" />
      </svg>
    </button>
  );
}