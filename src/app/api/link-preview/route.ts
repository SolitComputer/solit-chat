import { NextResponse } from "next/server";
import http from "node:http";
import https from "node:https";
import dns from "node:dns";
import net from "node:net";
import { withAuth } from "@/lib/auth";

export const runtime = "nodejs";

// GET /api/link-preview?url=<http(s) url> → { title, description, image, site_name, url }
// Server ambil <head> halaman lalu baca tag Open Graph / Twitter / <title>.
//
// KEAMANAN (anti-SSRF): server ini nggak boleh dipakai buat nembak jaringan internal.
//  - cuma http/https, port 80/443
//  - DNS di-resolve sendiri (custom lookup) → semua IP privat/loopback/link-local DITOLAK.
//    Dicek di koneksi yang SAMA yang dipakai request → aman dari DNS rebinding.
//  - redirect diikuti manual (maks 4), tiap hop dicek ulang
//  - timeout 6 detik, body maks 600 KB, cuma content-type HTML

type Preview = {
  url: string;
  title: string | null;
  description: string | null;
  image: string | null;
  site_name: string | null;
};

const MAX_BYTES = 600 * 1024;
const TIMEOUT_MS = 6000;
const MAX_REDIRECTS = 4;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 jam
const NEG_TTL_MS = 30 * 60 * 1000; // gagal → cache 30 menit
const CACHE_MAX = 500;

const cache = new Map<string, { at: number; ttl: number; data: Preview | null }>();

function cacheGet(key: string): { hit: boolean; data: Preview | null } {
  const e = cache.get(key);
  if (!e) return { hit: false, data: null };
  if (Date.now() - e.at > e.ttl) {
    cache.delete(key);
    return { hit: false, data: null };
  }
  return { hit: true, data: e.data };
}
function cacheSet(key: string, data: Preview | null) {
  if (cache.size >= CACHE_MAX) {
    const oldest = cache.keys().next().value;
    if (oldest !== undefined) cache.delete(oldest);
  }
  cache.set(key, { at: Date.now(), ttl: data ? CACHE_TTL_MS : NEG_TTL_MS, data });
}

function isPrivateIp(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split(".").map(Number);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true; // CGNAT
    if (a === 192 && b === 0) return true;
    if (a === 198 && (b === 18 || b === 19)) return true;
    if (a >= 224) return true; // multicast / reserved
    return false;
  }
  if (net.isIPv6(ip)) {
    const v = ip.toLowerCase();
    if (v === "::" || v === "::1") return true;
    const mapped = /^::ffff:(\d+\.\d+\.\d+\.\d+)$/.exec(v);
    if (mapped) return isPrivateIp(mapped[1]);
    if (v.startsWith("fc") || v.startsWith("fd")) return true; // ULA
    if (/^fe[89ab]/.test(v)) return true; // link-local
    if (v.startsWith("ff")) return true; // multicast
    return false;
  }
  return true; // format aneh → tolak
}

// Custom DNS lookup: tolak kalau ADA satu pun IP privat.
function safeLookup(hostname: string, options: any, callback: any) {
  dns.promises
    .lookup(hostname, { all: true })
    .then((addrs) => {
      if (addrs.length === 0 || addrs.some((a) => isPrivateIp(a.address))) {
        callback(Object.assign(new Error("Alamat diblokir"), { code: "EBLOCKED" }));
        return;
      }
      if (options && options.all) callback(null, addrs);
      else callback(null, addrs[0].address, addrs[0].family);
    })
    .catch((e) => callback(e));
}

function validateUrl(raw: string): URL | null {
  let u: URL;
  try {
    u = new URL(raw);
  } catch {
    return null;
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return null;
  if (u.username || u.password) return null;
  if (u.port && u.port !== "80" && u.port !== "443") return null;
  const host = u.hostname.toLowerCase();
  if (!host || host === "localhost" || host.endsWith(".localhost") || host.endsWith(".local") || host.endsWith(".internal")) {
    return null;
  }
  const bare = host.replace(/^\[|\]$/g, "");
  if (net.isIP(bare) && isPrivateIp(bare)) return null;
  return u;
}

type RawResp = { status: number; location?: string; ctype: string; body: Buffer };

function requestOnce(u: URL): Promise<RawResp> {
  return new Promise((resolve, reject) => {
    const mod = u.protocol === "https:" ? https : http;
    const req = mod.request(
      u,
      {
        method: "GET",
        lookup: safeLookup as any,
        timeout: TIMEOUT_MS,
        headers: {
          "User-Agent": "Mozilla/5.0 (compatible; SolitChatLinkPreview/1.0)",
          Accept: "text/html,application/xhtml+xml;q=0.9,*/*;q=0.5",
          "Accept-Language": "id,en;q=0.8",
          "Accept-Encoding": "identity",
        },
      },
      (res) => {
        const status = res.statusCode ?? 0;
        const ctype = String(res.headers["content-type"] ?? "");
        if (status >= 300 && status < 400) {
          res.resume();
          resolve({ status, location: res.headers.location, ctype, body: Buffer.alloc(0) });
          return;
        }
        if (status !== 200 || !/text\/html|application\/xhtml/i.test(ctype)) {
          res.resume();
          resolve({ status, ctype, body: Buffer.alloc(0) });
          return;
        }
        const chunks: Buffer[] = [];
        let size = 0;
        let done = false;
        const finish = () => {
          if (done) return;
          done = true;
          resolve({ status, ctype, body: Buffer.concat(chunks) });
        };
        res.on("data", (c: Buffer) => {
          chunks.push(c);
          size += c.length;
          // Cukup sampai </head> — tag OG selalu di head.
          if (size >= MAX_BYTES || c.toString("latin1").toLowerCase().includes("</head")) {
            finish();
            res.destroy();
          }
        });
        res.on("end", finish);
        res.on("error", finish);
      }
    );
    req.on("timeout", () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    req.end();
  });
}

function decodeEntities(s: string): string {
  return s
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => safeChar(parseInt(h, 16)))
    .replace(/&#(\d+);/g, (_, d) => safeChar(parseInt(d, 10)))
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&");
}
function safeChar(cp: number): string {
  try {
    return Number.isFinite(cp) && cp > 0 && cp <= 0x10ffff ? String.fromCodePoint(cp) : "";
  } catch {
    return "";
  }
}
function clean(s: string | undefined, max: number): string | null {
  if (!s) return null;
  const t = decodeEntities(s).replace(/\s+/g, " ").trim();
  return t ? t.slice(0, max) : null;
}

function decodeBody(buf: Buffer, ctype: string): string {
  const head = buf.subarray(0, 4096).toString("latin1");
  const cs =
    /charset=["']?([\w-]+)/i.exec(ctype)?.[1] ??
    /<meta[^>]+charset=["']?([\w-]+)/i.exec(head)?.[1] ??
    "utf-8";
  try {
    return new TextDecoder(cs.toLowerCase()).decode(buf);
  } catch {
    return new TextDecoder("utf-8").decode(buf);
  }
}

function parseHtml(html: string, finalUrl: URL): Preview {
  const meta: Record<string, string> = {};
  for (const tag of html.match(/<meta\s[^>]*>/gi) ?? []) {
    const attrs: Record<string, string> = {};
    for (const m of tag.matchAll(/([a-zA-Z_:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+))/g)) {
      attrs[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
    }
    const key = (attrs.property || attrs.name || attrs.itemprop || "").toLowerCase();
    if (key && attrs.content !== undefined && meta[key] === undefined) meta[key] = attrs.content;
  }
  const titleTag = /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1];
  const rawImage = meta["og:image:secure_url"] || meta["og:image"] || meta["og:image:url"] || meta["twitter:image"] || meta["twitter:image:src"];
  let image: string | null = null;
  if (rawImage) {
    try {
      const abs = new URL(decodeEntities(rawImage.trim()), finalUrl);
      // Cuma https — gambar http bakal diblok browser (mixed content) di chat.solit.id.
      if (abs.protocol === "https:") image = abs.toString();
    } catch {
      /* abaikan */
    }
  }
  return {
    url: finalUrl.toString(),
    title: clean(meta["og:title"] || meta["twitter:title"] || titleTag, 200),
    description: clean(meta["og:description"] || meta["twitter:description"] || meta["description"], 300),
    image,
    site_name: clean(meta["og:site_name"], 80) ?? finalUrl.hostname.replace(/^www\./, ""),
  };
}

async function fetchPreview(start: URL): Promise<Preview | null> {
  let current = start;
  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const res = await requestOnce(current);
    if (res.status >= 300 && res.status < 400) {
      if (!res.location) return null;
      const next = validateUrl(new URL(res.location, current).toString());
      if (!next) return null;
      current = next;
      continue;
    }
    if (res.status !== 200 || res.body.length === 0) return null;
    const p = parseHtml(decodeBody(res.body, res.ctype), current);
    // Tanpa judul & gambar = nggak ada yang layak ditampilkan.
    return p.title || p.image ? p : null;
  }
  return null;
}

export const GET = withAuth(async (req) => {
  const raw = new URL(req.url).searchParams.get("url") ?? "";
  if (raw.length > 2048) {
    return NextResponse.json({ success: false, message: "URL terlalu panjang" }, { status: 400 });
  }
  const target = validateUrl(raw);
  if (!target) {
    return NextResponse.json({ success: false, message: "URL tidak didukung" }, { status: 400 });
  }
  const key = target.toString();
  const cached = cacheGet(key);
  let data: Preview | null;
  if (cached.hit) {
    data = cached.data;
  } else {
    try {
      data = await fetchPreview(target);
    } catch {
      data = null;
    }
    cacheSet(key, data);
  }
  return NextResponse.json(
    { success: true, preview: data },
    { headers: { "Cache-Control": "private, max-age=3600" } }
  );
});
