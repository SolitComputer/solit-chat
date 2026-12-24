// BATCH 3 #4 — Tema Obrolan (wallpaper chat).
// Preset dibuat sebagai pair (warna bg + pattern SVG inline opsional).
// Simpan:
//   - localStorage "chat-theme:global" → id preset dipakai semua chat tanpa override.
//   - localStorage "chat-theme:<key>"  → override per-chat (key = dm:<uid> / group:<gid>).
// Apply ke .chat-wallpaper via inline style var (--wp-bg, --wp-pattern) — globals.css
// tetap punya fallback var(--surface-chat).

export type ChatThemePreset = {
  id: string;
  label: string;
  // background color (solid). Warna final dari theme.
  bg: string;
  // Inline SVG data-URI pattern — opsional (untuk preset "pattern").
  pattern?: string;
  // Warna swatch di picker (biasanya = bg, bisa beda biar vivid di thumbnail).
  swatch?: string;
};

// SVG dot/polka pattern sederhana.
function dotsPattern(fill: string, size = 20): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='${size}' height='${size}'><circle cx='${size / 2}' cy='${size / 2}' r='1.6' fill='${fill}' fill-opacity='0.35'/></svg>`;
  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
}

// SVG diagonal lines pattern.
function linesPattern(stroke: string): string {
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='16' height='16'><path d='M0 16 L16 0' stroke='${stroke}' stroke-opacity='0.14' stroke-width='1'/></svg>`;
  return `url("data:image/svg+xml;utf8,${encodeURIComponent(svg)}")`;
}

export const PRESETS: ChatThemePreset[] = [
  { id: "default", label: "Standar", bg: "#f4f6f8" },
  { id: "white", label: "Putih", bg: "#ffffff" },
  { id: "mint", label: "Mint", bg: "#e9f6ef", swatch: "#86efac" },
  { id: "sky", label: "Langit", bg: "#eaf2fb", swatch: "#93c5fd" },
  { id: "peach", label: "Peach", bg: "#fdecec", swatch: "#fca5a5" },
  { id: "sand", label: "Pasir", bg: "#f5efe3", swatch: "#eab308" },
  { id: "lavender", label: "Lavender", bg: "#f2ecfa", swatch: "#c4b5fd" },
  { id: "dark", label: "Gelap", bg: "#1f2937", swatch: "#334155" },
  { id: "dots-mint", label: "Titik Mint", bg: "#e9f6ef", pattern: dotsPattern("#047857"), swatch: "#6ee7b7" },
  { id: "dots-sky", label: "Titik Langit", bg: "#eaf2fb", pattern: dotsPattern("#1d4ed8"), swatch: "#60a5fa" },
  { id: "lines-sand", label: "Garis Pasir", bg: "#f5efe3", pattern: linesPattern("#92400e"), swatch: "#fbbf24" },
  { id: "lines-slate", label: "Garis Abu", bg: "#eef1f5", pattern: linesPattern("#334155"), swatch: "#94a3b8" },
];

const GLOBAL_KEY = "chat-theme:global";
const perKey = (scope: string) => `chat-theme:${scope}`;

// Resolve preset id untuk scope tertentu.
// scope = "dm:<uid>" | "group:<gid>" | "ai:mira" | "ai:melody" | ...
// Urutan: per-scope → global → default.
export function getThemeId(scope: string | null): string {
  if (typeof window === "undefined") return "default";
  try {
    if (scope) {
      const v = localStorage.getItem(perKey(scope));
      if (v) return v;
    }
    const g = localStorage.getItem(GLOBAL_KEY);
    if (g) return g;
  } catch {
    /* localStorage mati (private mode / sandbox) */
  }
  return "default";
}

export function getPreset(id: string): ChatThemePreset {
  return PRESETS.find((p) => p.id === id) ?? PRESETS[0];
}

// Simpan: scope = null → simpan ke global. Pakai {alsoGlobal: true}
// untuk "Terapkan ke semua".
export function setTheme(scope: string | null, id: string, opts?: { alsoGlobal?: boolean }) {
  if (typeof window === "undefined") return;
  try {
    if (scope) {
      localStorage.setItem(perKey(scope), id);
    }
    if (!scope || opts?.alsoGlobal) {
      localStorage.setItem(GLOBAL_KEY, id);
    }
    // Broadcast ke komponen lain (sidebar / room lain yang sedang terbuka).
    window.dispatchEvent(
      new CustomEvent("chat-theme-change", { detail: { scope, id } })
    );
  } catch {
    /* ignore */
  }
}

export function resetTheme(scope: string | null) {
  if (typeof window === "undefined") return;
  try {
    if (scope) localStorage.removeItem(perKey(scope));
    else localStorage.removeItem(GLOBAL_KEY);
    window.dispatchEvent(new CustomEvent("chat-theme-change", { detail: { scope } }));
  } catch {
    /* ignore */
  }
}

// Style inline buat dipasang di <div className="chat-wallpaper" style={...}>.
// Preset "default" (Standar) → return empty style agar CSS .chat-wallpaper
// ambil alih dengan var(--surface-chat) yang SUDAH dark-aware (light: #f0f2f5,
// dark: #0a0f1a). Preset lain tetap pakai warna-nya — user memilih secara sadar.
export function presetToStyle(preset: ChatThemePreset): React.CSSProperties {
  if (preset.id === "default") {
    return {};
  }
  if (preset.pattern) {
    return { backgroundColor: preset.bg, backgroundImage: preset.pattern };
  }
  return { backgroundColor: preset.bg };
}
