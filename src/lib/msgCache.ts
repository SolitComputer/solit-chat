// Cache pesan di localStorage → chat kebuka INSTAN tanpa skeleton, dan tahan
// walau app ditutup (beda dari cache memori yang ilang tiap restart).
// Simpan N pesan terakhir per chat biar nggak nembus kuota localStorage.
const PREFIX = "msgcache:";
const MAX_PER_CHAT = 60;

export function getCachedMessages<T>(key: string): T[] | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(PREFIX + key);
    return raw ? (JSON.parse(raw) as T[]) : null;
  } catch {
    return null;
  }
}

export function setCachedMessages<T>(key: string, msgs: T[]): void {
  if (typeof window === "undefined") return;
  try {
    const tail = msgs.length > MAX_PER_CHAT ? msgs.slice(-MAX_PER_CHAT) : msgs;
    window.localStorage.setItem(PREFIX + key, JSON.stringify(tail));
  } catch {
    /* kuota penuh / private mode → lewati, bukan fatal */
  }
}

// Panggil saat LOGOUT biar user berikutnya di HP yang sama nggak lihat cache lama.
export function clearMsgCache(): void {
  if (typeof window === "undefined") return;
  try {
    Object.keys(window.localStorage)
      .filter((k) => k.startsWith(PREFIX))
      .forEach((k) => window.localStorage.removeItem(k));
  } catch {
    /* noop */
  }
}