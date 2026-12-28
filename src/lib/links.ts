// Deteksi URL di teks pesan — dipakai buat linkify bubble & pratinjau link.
// Pure (tanpa "use client").

const URL_RE = /\b(?:https?:\/\/|www\.)[^\s<>"']+/gi;
const TRAIL_RE = /[.,!?;:'"”’)\]}>]+$/;

export type TextPart = { kind: "text"; text: string } | { kind: "url"; text: string; href: string };

// Buang tanda baca di ujung URL ("lihat https://x.com/a." → URL tanpa titik),
// tapi pertahankan ")" kalau memang pasangan "(" di dalam URL (mis. Wikipedia).
function trimTrailing(u: string): string {
  let out = u;
  for (;;) {
    const m = TRAIL_RE.exec(out);
    if (!m) break;
    const ch = out[out.length - 1];
    if (ch === ")" && (out.match(/\(/g)?.length ?? 0) >= (out.match(/\)/g)?.length ?? 0)) break;
    out = out.slice(0, -1);
  }
  return out;
}

function toHref(raw: string): string {
  return /^https?:\/\//i.test(raw) ? raw : `https://${raw}`;
}

export function splitLinks(text: string): TextPart[] {
  const out: TextPart[] = [];
  let last = 0;
  for (const m of text.matchAll(URL_RE)) {
    const start = m.index ?? 0;
    const url = trimTrailing(m[0]);
    if (!url || url.length < 5) continue;
    if (start > last) out.push({ kind: "text", text: text.slice(last, start) });
    out.push({ kind: "url", text: url, href: toHref(url) });
    last = start + url.length;
  }
  if (last < text.length) out.push({ kind: "text", text: text.slice(last) });
  return out;
}

// URL pertama di teks (buat kartu pratinjau). null kalau tidak ada.
export function firstUrl(text: string | null | undefined): string | null {
  if (!text) return null;
  const part = splitLinks(text).find((p) => p.kind === "url");
  return part && part.kind === "url" ? part.href : null;
}
