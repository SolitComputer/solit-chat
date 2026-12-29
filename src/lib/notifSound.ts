// Preset nada notifikasi (poin 6). Semua disintesis via Web Audio — tanpa file,
// jadi tidak nambah aset & reliabel di WebView APK. Dipakai bareng oleh
// useChatNotifications (bunyi beneran) & NotifSoundModal (preview).
export type NotifSoundId = "tritone" | "ding" | "pop" | "chime" | "blip" | "none";

export const NOTIF_SOUNDS: { id: NotifSoundId; label: string }[] = [
  { id: "tritone", label: "Tri-tone (default)" },
  { id: "ding", label: "Ding" },
  { id: "pop", label: "Pop" },
  { id: "chime", label: "Chime" },
  { id: "blip", label: "Blip" },
  { id: "none", label: "Senyap (tanpa suara)" },
];

const LS_KEY = "solit:notif-sound";

export function getNotifSound(): NotifSoundId {
  if (typeof window === "undefined") return "tritone";
  const v = window.localStorage.getItem(LS_KEY) as NotifSoundId | null;
  return v && NOTIF_SOUNDS.some((s) => s.id === v) ? v : "tritone";
}

export function setNotifSound(id: NotifSoundId): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LS_KEY, id);
  } catch {
    /* noop */
  }
}

// Mainkan preset. `ctx` = AudioContext yang sudah di-unlock dari interaksi user.
export function playNotifSound(
  ctx: AudioContext,
  id: NotifSoundId = getNotifSound()
): void {
  if (id === "none") return;
  const now = ctx.currentTime;
  const beep = (
    freq: number,
    start: number,
    dur: number,
    type: OscillatorType = "sine",
    peak = 0.25
  ) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g);
    g.connect(ctx.destination);
    o.type = type;
    o.frequency.setValueAtTime(freq, now + start);
    g.gain.setValueAtTime(0.0001, now + start);
    g.gain.exponentialRampToValueAtTime(peak, now + start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
    o.start(now + start);
    o.stop(now + start + dur + 0.02);
  };
  switch (id) {
    case "ding":
      beep(1318, 0, 0.5, "sine", 0.3);
      break;
    case "pop":
      beep(440, 0, 0.12, "triangle", 0.3);
      break;
    case "chime":
      beep(784, 0, 0.3, "sine");
      beep(1047, 0.12, 0.35, "sine");
      beep(1319, 0.24, 0.4, "sine");
      break;
    case "blip":
      beep(1000, 0, 0.08, "square", 0.18);
      beep(1400, 0.09, 0.08, "square", 0.18);
      break;
    case "tritone":
    default:
      beep(880, 0, 0.18, "sine");
      beep(1175, 0.12, 0.25, "sine");
      break;
  }
}

// ===== Suara dalam chat (chat sedang dibuka) =====
// Penanda pendek & pelan saat pesan orang lain masuk di chat yang sedang dibuka.
// Toggle per perangkat (localStorage), default aktif.
const LS_IN_CHAT = "solit:in-chat-sound";

export function getInChatSound(): boolean {
  if (typeof window === "undefined") return true;
  return window.localStorage.getItem(LS_IN_CHAT) !== "0";
}

export function setInChatSound(on: boolean): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(LS_IN_CHAT, on ? "1" : "0");
  } catch {
    /* noop */
  }
}

// Versi Web Audio (browser/desktop). APK pakai file res/raw/notif_chatin_*.wav
// dengan bunyi yang sama (lihat NotifTone.java).
export function playInChatWeb(ctx: AudioContext): void {
  const now = ctx.currentTime;
  const beep = (freq: number, start: number, dur: number, peak: number) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.connect(g);
    g.connect(ctx.destination);
    o.type = "sine";
    o.frequency.setValueAtTime(freq, now + start);
    g.gain.setValueAtTime(0.0001, now + start);
    g.gain.exponentialRampToValueAtTime(peak, now + start + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, now + start + dur);
    o.start(now + start);
    o.stop(now + start + dur + 0.02);
  };
  beep(740, 0, 0.07, 0.12);
  beep(988, 0.06, 0.09, 0.1);
}
