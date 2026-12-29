"use client";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { MessageListSkeleton } from "@/components/Skeleton";
import EmptyState from "@/components/EmptyState";
import { Lightbox } from "@/components/AttachmentView";
import { formatTime, formatDateSeparator } from "@/lib/format";
import { parseMiraOptions, type MiraOption } from "@/lib/mira/options";
import ContextMenu, { MenuAction, MenuItem } from "@/components/ContextMenu";
import ForwardModal from "@/components/ForwardModal";
import { getCachedMessages, setCachedMessages } from "@/lib/msgCache";
import { useClearChatNotification } from "@/lib/nativeNotif";
import dynamic from "next/dynamic";

const MiraChart = dynamic(() => import("@/components/MiraChart"), {
  ssr: false,
  loading: () => <div className="mt-2 h-[230px] w-[min(520px,72vw)] rounded-lg bg-black/5 animate-pulse" />,
});

type MiraMsg = {
  id: string;
  role: "user" | "assistant" | "system";
  content: string;
  metadata: Record<string, any> | null;
  created_at: string;
};

function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${d.getMonth()}-${d.getDate()}`;
}

// Render inline (dipakai di baris biasa, list, label & sel tabel):
// **bold**, `code`, dan _miring_.
function renderInline(text: string, keyBase: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|_[^_\s][^_]*_)/g;
  let match: RegExpExecArray | null;
  let lastEnd = 0;
  let key = 0;
  while ((match = regex.exec(text)) !== null) {
    const tok = match[0];
    const start = match.index;
    if (tok.startsWith("_")) {
      // _miring_ cuma kalau berdiri sendiri — bukan bagian kata / snake_case.
      const before = start > 0 ? text[start - 1] : " ";
      const after = start + tok.length < text.length ? text[start + tok.length] : " ";
      if (!/[\s(]/.test(before) || !/[\s.,;:!?)]/.test(after) || /\s_$/.test(tok)) {
        regex.lastIndex = start + 1;
        continue;
      }
    }
    if (start > lastEnd) parts.push(text.slice(lastEnd, start));
    if (tok.startsWith("**")) {
      parts.push(<strong key={`${keyBase}-b-${key++}`}>{tok.slice(2, -2)}</strong>);
    } else if (tok.startsWith("`")) {
      parts.push(
        <code
          key={`${keyBase}-c-${key++}`}
          className="px-1.5 py-0.5 rounded bg-black/10 text-[12.5px] font-mono break-all"
        >
          {tok.slice(1, -1)}
        </code>
      );
    } else {
      parts.push(<em key={`${keyBase}-i-${key++}`}>{tok.slice(1, -1)}</em>);
    }
    lastEnd = start + tok.length;
  }
  if (lastEnd < text.length) parts.push(text.slice(lastEnd));
  return parts.length ? parts : [text];
}

// Cek apakah sebuah baris adalah GARIS PEMISAH tabel Markdown (|---|---|).
function isTableSeparator(line: string): boolean {
  const t = line.trim();
  if (!t.includes("-") || !t.includes("|")) return false;
  const cells = t.replace(/^\|/, "").replace(/\|$/, "").split("|");
  return cells.length > 0 && cells.every((c) => /^\s*:?-+:?\s*$/.test(c));
}

// Pecah 1 baris tabel jadi sel-sel (buang pipe tepi kiri/kanan).
function splitTableRow(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

// Satu "blok" isi pesan Mira: paragraf, judul, list, label: nilai, atau tabel.
type MiraBlock =
  | { t: "p"; lines: string[]; tight?: boolean }
  | { t: "h"; text: string; tight?: boolean }
  | { t: "ul"; items: string[]; tight?: boolean }
  | { t: "ol"; items: { n: string; text: string }[]; tight?: boolean }
  | { t: "kv"; rows: { k: string; v: string }[]; tight?: boolean }
  | { t: "table"; header: string[]; rows: string[][]; tight?: boolean };

const RE_HEADING = /^#{1,4}\s+(.+)$/;
const RE_BULLET = /^[-•*]\s+(.+)$/;
const RE_NUMBERED = /^(\d{1,2})[.)]\s+(.+)$/;
// "Label: nilai" — label pendek 1–2 kata (huruf saja), diawali huruf kapital.
// Contoh cocok: "Pemohon:", "Analisa Mira:", "Disetujui oleh:". Kalimat biasa
// yang kebetulan ada titik dua (3+ kata / ada angka / koma) TIDAK kena.
const RE_LABEL = /^([A-Z][A-Za-z]*(?:\s[A-Za-z]+)?)\s*:\s*(.*)$/;

// Pecah teks jadi blok-blok. Baris kosong = paragraf baru.
function parseBlocks(content: string): MiraBlock[] {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: MiraBlock[] = [];
  // fresh = baris berikutnya wajib mulai blok baru (awal teks / habis baris kosong).
  const st = { fresh: true };
  const push = (b: MiraBlock) => {
    const prev = blocks[blocks.length - 1];
    // Blok yang langsung nempel di bawah judul (tanpa baris kosong) → jaraknya rapat.
    if (!st.fresh && prev && prev.t === "h") b.tight = true;
    blocks.push(b);
    st.fresh = false;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const tl = line.trim();
    if (tl === "") {
      st.fresh = true;
      continue;
    }
    // Tabel Markdown: baris ber-"|" + baris berikutnya garis pemisah.
    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const header = splitTableRow(line);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim() !== "" && lines[j].includes("|")) {
        rows.push(splitTableRow(lines[j]));
        j++;
      }
      push({ t: "table", header, rows });
      st.fresh = true;
      i = j - 1;
      continue;
    }
    const last = st.fresh ? undefined : blocks[blocks.length - 1];

    const mH = tl.match(RE_HEADING);
    if (mH) {
      push({ t: "h", text: mH[1].trim() });
      continue;
    }
    const mB = tl.match(RE_BULLET);
    if (mB) {
      if (last && last.t === "ul") last.items.push(mB[1].trim());
      else push({ t: "ul", items: [mB[1].trim()] });
      continue;
    }
    const mN = tl.match(RE_NUMBERED);
    if (mN) {
      if (last && last.t === "ol") last.items.push({ n: mN[1], text: mN[2].trim() });
      else push({ t: "ol", items: [{ n: mN[1], text: mN[2].trim() }] });
      continue;
    }
    // Baris menjorok tepat di bawah item list = lanjutan item itu.
    if (last && (last.t === "ul" || last.t === "ol") && /^\s{2,}\S/.test(line)) {
      if (last.t === "ul") last.items[last.items.length - 1] += " " + tl;
      else last.items[last.items.length - 1].text += " " + tl;
      continue;
    }
    const mL = tl.length <= 200 && !/https?:\/\//i.test(tl) ? tl.match(RE_LABEL) : null;
    if (mL) {
      const k = mL[1].trim();
      const v = mL[2].trim();
      if (!v) {
        // "Analisa Mira:" tanpa isi = judul bagian.
        push({ t: "h", text: k });
      } else if (last && last.t === "kv") {
        last.rows.push({ k, v });
      } else {
        push({ t: "kv", rows: [{ k, v }] });
      }
      continue;
    }
    if (last && last.t === "p") last.lines.push(tl);
    else push({ t: "p", lines: [tl] });
  }
  return blocks;
}

// Render isi pesan Mira jadi blok rapi: paragraf berjarak, judul tebal,
// bullet/nomor menjorok, "Label: nilai" sejajar, tabel Markdown jadi <table>.
function renderContent(content: string): React.ReactNode[] {
  return parseBlocks(content).map((b, bi) => {
    const key = `blk-${bi}`;
    // Jarak antar blok: normal mt-2.5, rapat mt-1 kalau nempel di bawah judul.
    const mt = bi === 0 ? "" : b.tight ? "mt-1" : "mt-2.5";
    switch (b.t) {
      case "h":
        return (
          <div key={key} className={`font-semibold ${mt}`}>
            {renderInline(b.text, key)}
          </div>
        );
      case "p":
        return (
          <p key={key} className={mt}>
            {b.lines.map((ln, li) => (
              <span key={li}>
                {renderInline(ln, `${key}-${li}`)}
                {li < b.lines.length - 1 && <br />}
              </span>
            ))}
          </p>
        );
      case "ul":
        return (
          <ul key={key} className={mt}>
            {b.items.map((it, ii) => (
              <li key={ii} className={`flex gap-2 ${ii > 0 ? "mt-1" : ""}`}>
                <span aria-hidden className="mt-[0.6em] h-[5px] w-[5px] shrink-0 rounded-full bg-current opacity-60" />
                <span className="min-w-0 flex-1">{renderInline(it, `${key}-${ii}`)}</span>
              </li>
            ))}
          </ul>
        );
      case "ol":
        return (
          <ol key={key} className={mt}>
            {b.items.map((it, ii) => (
              <li key={ii} className={`flex gap-2 ${ii > 0 ? "mt-1" : ""}`}>
                <span className="shrink-0 min-w-[1.1rem] tabular-nums opacity-70">{it.n}.</span>
                <span className="min-w-0 flex-1">{renderInline(it.text, `${key}-${ii}`)}</span>
              </li>
            ))}
          </ol>
        );
      case "kv":
        return (
          <div key={key} className={`grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 ${mt}`}>
            {b.rows.map((r, ri) => (
              <div key={ri} className="contents">
                <span className="font-semibold opacity-75 whitespace-nowrap">{r.k}</span>
                <span className="min-w-0">{renderInline(r.v, `${key}-${ri}`)}</span>
              </div>
            ))}
          </div>
        );
      case "table":
        return (
          <div key={key} className={`overflow-x-auto ${mt}`}>
            <table className="w-full text-[13px] border-collapse">
              <thead>
                <tr>
                  {b.header.map((h, hi) => (
                    <th
                      key={hi}
                      className="border border-black/15 bg-black/[0.04] px-2 py-1 text-left font-semibold whitespace-normal"
                    >
                      {renderInline(h, `${key}-th-${hi}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.rows.map((r, ri) => (
                  <tr key={ri}>
                    {r.map((c, ci) => (
                      <td key={ci} className="border border-black/15 px-2 py-1 align-top whitespace-normal">
                        {renderInline(c, `${key}-td-${ri}-${ci}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      default:
        return null;
    }
  });
}

function MiraBadge() {
  return (
    <span className="inline-flex items-center gap-1 ml-2 px-1.5 py-0.5 rounded bg-[color:var(--brand-50)] text-[10px] font-semibold text-[color:var(--brand-700)] uppercase tracking-wide">
      AI
    </span>
  );
}

function MiraAvatar({ size = 36 }: { size?: number }) {
  return (
    <img
      src="/mira-avatar.png"
      alt="Mira"
      width={size}
      height={size}
      style={{ width: size, height: size }}
      className="shrink-0 rounded-full object-cover bg-white ring-1 ring-black/5"
      aria-label="Mira"
    />
  );
}

// ---- Lampiran (multi) ----
type AttKind = "image" | "video" | "pdf" | "sheet" | "doc" | "text" | "other";
type LocalAtt = { file: File; kind: AttKind; previewUrl: string | null };

const MAX_ATTACHMENTS = 10;
const MAX_VIDEO_SECONDS = 15;

function clientKind(f: File): AttKind {
  const ct = (f.type || "").toLowerCase();
  const ext = f.name.toLowerCase().split(".").pop() ?? "";
  if (ct.startsWith("image/")) return "image";
  if (ct.startsWith("video/")) return "video";
  if (ct === "application/pdf" || ext === "pdf") return "pdf";
  if (ct.includes("spreadsheet") || ct.includes("excel") || ct === "text/csv" || ["xlsx", "xls", "csv"].includes(ext)) return "sheet";
  if (ct.includes("wordprocessingml") || ct === "application/msword" || ["docx", "doc"].includes(ext)) return "doc";
  if (ct.startsWith("text/") || ["txt", "md", "json", "log", "ts", "tsx", "js", "jsx", "html", "css", "xml", "yml", "yaml"].includes(ext)) return "text";
  return "other";
}

function fileBadge(kind: AttKind): string {
  switch (kind) {
    case "pdf": return "PDF";
    case "sheet": return "XLS";
    case "doc": return "DOC";
    case "text": return "TXT";
    case "video": return "VID";
    default: return "FILE";
  }
}

function getVideoDuration(f: File): Promise<number> {
  return new Promise((resolve) => {
    try {
      const url = URL.createObjectURL(f);
      const v = document.createElement("video");
      v.preload = "metadata";
      v.onloadedmetadata = () => { URL.revokeObjectURL(url); resolve(v.duration || 0); };
      v.onerror = () => { URL.revokeObjectURL(url); resolve(0); };
      v.src = url;
    } catch { resolve(0); }
  });
}

// Cache pesan Mira di localStorage (@/lib/msgCache) → tahan walau app ditutup.
const MIRA_CACHE_KEY = "mira";

export default function MiraRoom() {
  const router = useRouter();
  // Notif APK: buka chat Mira → notif Mira hilang dari panel.
  useClearChatNotification("mira", "mira");
  const [messages, setMessages] = useState<MiraMsg[]>(() => getCachedMessages<MiraMsg>(MIRA_CACHE_KEY) ?? []);
  const [loading, setLoading] = useState(() => getCachedMessages<MiraMsg>(MIRA_CACHE_KEY) === null);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [atts, setAtts] = useState<LocalAtt[]>([]);
  const [uploading, setUploading] = useState(false);
  const [dragActive, setDragActive] = useState(false);
  const bottomRef = useRef<HTMLDivElement>(null);
  const textRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  // State reply (gaya WhatsApp) — kutipan tampil di bar atas composer.
  const [replyingTo, setReplyingTo] = useState<{
    id: string;
    role: "user" | "assistant" | "system";
    excerpt: string;
  } | null>(null);
  const longPressRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const firstScrollRef = useRef(true);
  // Pagination "muat pesan lebih lama" (scroll ke atas → load pesan lama).
  const scrollerRef = useRef<HTMLDivElement>(null);
  const [hasMore, setHasMore] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const prependRef = useRef<{ h: number; t: number } | null>(null);
  const [lightboxUrl, setLightboxUrl] = useState<string | null>(null);
  // Context menu (long-press / klik-kanan) + forward — biar Mira punya
  // Teruskan/Salin kayak chat biasa.
  const [ctxMenu, setCtxMenu] = useState<{ x: number; y: number; msg: MiraMsg } | null>(null);
  const [forwardPayload, setForwardPayload] = useState<any[] | null>(null);

  // Teks bersih buat copy/forward — buang tag <pilihan> & penanda bold.
  function plainText(content: string): string {
    return (content ?? "").replace(/<pilihan>[\s\S]*?<\/pilihan>/g, "").replace(/\*\*/g, "").trim();
  }
  function ctxItems(m: MiraMsg): MenuItem[] {
    const items: MenuItem[] = [{ key: "reply", label: "Balas" }];
    if (plainText(m.content)) {
      items.push({ key: "copy", label: "Salin" });
      items.push({ key: "forward", label: "Teruskan" });
    }
    return items;
  }
  function onCtxPick(action: MenuAction, m: MiraMsg) {
    if (action === "reply") {
      startReply(m);
    } else if (action === "copy") {
      const t = plainText(m.content);
      if (t) navigator.clipboard?.writeText(t).catch(() => { });
    } else if (action === "forward") {
      const t = plainText(m.content);
      setForwardPayload([
        {
          content: t,
          attachment_url: null,
          attachment_type: null,
          attachment_name: null,
          attachment_size: null,
          attachment_duration: null,
          poll_id: null,
        },
      ]);
    }
  }

  function excerptOf(m: MiraMsg): string {
    const text = (m.content ?? "").trim();
    if (text.length > 0) return text.slice(0, 140);
    const _a = (m.metadata as any)?.attachments;
    if (Array.isArray(_a) && _a.length > 0) return `📎 ${_a.length} lampiran`;
    if (m.metadata?.image_path || m.metadata?.image_url) return "📷 Gambar";
    return "";
  }

  function startReply(m: MiraMsg) {
    // Pesan optimistic belum punya ID valid di server → jangan reply ke situ.
    if (m.id.startsWith("optimistic-")) return;
    setReplyingTo({ id: m.id, role: m.role, excerpt: excerptOf(m) });
    textRef.current?.focus();
  }

  function cancelLongPress() {
    if (longPressRef.current) {
      clearTimeout(longPressRef.current);
      longPressRef.current = null;
    }
  }
  function handleTouchStart(e: React.TouchEvent, m: MiraMsg) {
    if (m.id.startsWith("optimistic-")) return;
    const t = e.touches[0];
    const x = t?.clientX ?? window.innerWidth / 2;
    const y = t?.clientY ?? window.innerHeight / 2;
    cancelLongPress();
    longPressRef.current = setTimeout(() => {
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        try { (navigator as any).vibrate?.(10); } catch { /* noop */ }
      }
      setCtxMenu({ x, y, msg: m });
      longPressRef.current = null;
    }, 450);
  }

  function scrollToMsg(id: string) {
    const el = document.getElementById(`mira-msg-${id}`);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
      el.classList.add("ring-2", "ring-[color:var(--brand-400)]");
      setTimeout(() => {
        el.classList.remove("ring-2", "ring-[color:var(--brand-400)]");
      }, 1200);
    }
  }

  const load = useCallback(async () => {
    try {
      const r = await fetch("/api/mira/messages?limit=300");
      const d = await r.json();
      if (d.success) {
        setMessages(d.messages);
        setHasMore(!!d.has_more);
        setCachedMessages(MIRA_CACHE_KEY, d.messages); // simpan ke localStorage
      }
    } finally {
      setLoading(false);
    }
  }, []);

  // Muat batch pesan yang LEBIH LAMA dari pesan paling atas (pagination).
  // Dipicu: scroll ke paling atas ATAU klik tombol "Muat pesan lebih lama".
  const loadOlder = useCallback(async () => {
    if (loadingMore || !hasMore) return;
    const oldest = messages[0];
    if (!oldest || oldest.id.startsWith("optimistic-")) return;
    setLoadingMore(true);
    const scroller = scrollerRef.current;
    const prevH = scroller ? scroller.scrollHeight : 0;
    const prevT = scroller ? scroller.scrollTop : 0;
    try {
      const r = await fetch(
        `/api/mira/messages?limit=100&before=${encodeURIComponent(oldest.created_at)}`
      );
      const d = await r.json();
      if (d.success && Array.isArray(d.messages)) {
        setHasMore(!!d.has_more);
        if (d.messages.length > 0) {
          setMessages((prev) => {
            const seen = new Set(prev.map((m) => m.id));
            const older = (d.messages as MiraMsg[]).filter((m) => !seen.has(m.id));
            if (older.length === 0) return prev;
            // Tandai update ini = PREPEND → posisi scroll dipertahankan (bukan ke bawah).
            prependRef.current = { h: prevH, t: prevT };
            return [...older, ...prev];
          });
        }
      }
    } catch {
      /* jaringan mati — biarin, bisa dicoba lagi */
    } finally {
      setLoadingMore(false);
    }
  }, [loadingMore, hasMore, messages]);

  useEffect(() => {
    load();
  }, [load]);

  useLayoutEffect(() => {
    if (messages.length === 0) return;
    const scroller = scrollerRef.current;
    // Habis prepend pesan lama → pertahankan posisi scroll (jangan loncat ke bawah).
    if (prependRef.current && scroller) {
      const { h, t } = prependRef.current;
      prependRef.current = null;
      scroller.scrollTop = scroller.scrollHeight - h + t;
      return;
    }
    // Pesan baru / pertama kali buka → scroll ke bawah.
    bottomRef.current?.scrollIntoView({ behavior: firstScrollRef.current ? "auto" : "smooth" });
    firstScrollRef.current = false;
  }, [messages.length]);
  // ---- Lampiran: tambah / hapus (multi — gambar/video/dokumen) ----
  async function addFiles(list: FileList | File[]) {
    const incoming = Array.from(list);
    const toAdd: LocalAtt[] = [];
    for (const f of incoming) {
      const kind = clientKind(f);
      if (kind === "video") {
        const dur = await getVideoDuration(f);
        if (dur > MAX_VIDEO_SECONDS) {
          alert(`Video "${f.name}" ${Math.round(dur)} dtk — maksimal ${MAX_VIDEO_SECONDS} detik, dilewati.`);
          continue;
        }
      }
      const previewUrl = kind === "image" || kind === "video" ? URL.createObjectURL(f) : null;
      toAdd.push({ file: f, kind, previewUrl });
    }
    if (toAdd.length === 0) return;
    setAtts((prev) => {
      const room = MAX_ATTACHMENTS - prev.length;
      if (room <= 0) {
        toAdd.forEach((a) => a.previewUrl && URL.revokeObjectURL(a.previewUrl));
        alert(`Maksimal ${MAX_ATTACHMENTS} lampiran.`);
        return prev;
      }
      const accepted = toAdd.slice(0, room);
      toAdd.slice(room).forEach((a) => a.previewUrl && URL.revokeObjectURL(a.previewUrl));
      if (toAdd.length > room) alert(`Sebagian dilewati — maksimal ${MAX_ATTACHMENTS} lampiran.`);
      return [...prev, ...accepted];
    });
  }

  function removeAtt(idx: number) {
    setAtts((prev) => {
      const a = prev[idx];
      if (a?.previewUrl) URL.revokeObjectURL(a.previewUrl);
      return prev.filter((_, i) => i !== idx);
    });
  }

  function clearAtts() {
    setAtts((prev) => {
      prev.forEach((a) => a.previewUrl && URL.revokeObjectURL(a.previewUrl));
      return [];
    });
  }

  function onFileChosen(e: React.ChangeEvent<HTMLInputElement>) {
    // Snapshot ke Array DULU, baru reset value. FileList itu "live" — begitu
    // e.target.value = "" dijalankan, FileList ikut dikosongin. Kalau kita cuma
    // simpan referensinya, list.length keburu jadi 0 dan addFiles gak jalan.
    const files = Array.from(e.target.files ?? []);
    e.target.value = "";
    if (files.length) addFiles(files);
  }

  // Drag & drop BANYAK file dari File Explorer ke area chat Mira.
  function onDragOver(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (!dragActive) setDragActive(true);
  }

  function onDragLeave(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    if (!e.currentTarget.contains(e.relatedTarget as Node)) setDragActive(false);
  }

  function onDrop(e: React.DragEvent<HTMLDivElement>) {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    const list = e.dataTransfer.files;
    if (list && list.length) addFiles(list);
  }

  async function send(textOverride?: string) {
    const body = (textOverride ?? input).trim();
    if ((!body && atts.length === 0) || sending || uploading) return;

    // Upload SEMUA lampiran dulu — endpoint sama dengan DM.
    const uploaded: { path: string; name: string; content_type: string; size?: number; kind: AttKind }[] = [];
    if (atts.length > 0) {
      setUploading(true);
      try {
        for (const a of atts) {
          const fd = new FormData();
          fd.append("file", a.file);
          const up = await fetch("/api/upload", { method: "POST", body: fd });
          const ud = await up.json();
          if (!ud.success) {
            setUploading(false);
            return;
          }
          uploaded.push({
            path: ud.path,
            name: ud.name,
            content_type: ud.content_type ?? a.file.type ?? "application/octet-stream",
            size: ud.size,
            kind: a.kind,
          });
        }
      } catch {
        setUploading(false);
        return;
      }
      setUploading(false);
    }
    const firstImage = uploaded.find((u) => u.kind === "image") ?? null;

    setSending(true);
    if (textOverride === undefined) setInput("");
    const sentCount = uploaded.length;
    clearAtts();
    // Snapshot reply_to lalu reset state — supaya bar kutipan ilang begitu kirim.
    const replySnapshot = replyingTo;
    setReplyingTo(null);

    const optimisticId = `optimistic-${Date.now()}`;
    const now = new Date().toISOString();
    setMessages((prev) => [
      ...prev,
      {
        id: optimisticId,
        role: "user",
        content: body || (sentCount > 0 ? `📎 ${sentCount} lampiran` : ""),
        metadata: replySnapshot ? { reply_to: replySnapshot } : null,
        created_at: now,
      },
    ]);
    try {
      const r = await fetch("/api/mira/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          body,
          image: firstImage
            ? { path: firstImage.path, name: firstImage.name, content_type: firstImage.content_type }
            : null,
          attachments: uploaded.map((u) => ({
            path: u.path,
            name: u.name,
            content_type: u.content_type,
            size: u.size,
          })),
          reply_to: replySnapshot ? { id: replySnapshot.id } : null,
        }),
      });
      // fetch TIDAK throw pada HTTP 500 — cek manual, kalau nggak pesan ilang diam-diam.
      const d = await r.json().catch(() => null);
      if (!r.ok || !d?.success) {
        throw new Error(d?.error || `Gagal kirim (HTTP ${r.status})`);
      }
      // Sukses → sinkron ke server (optimistic diganti pesan asli + balasan Mira).
      await load();
    } catch (err) {
      // JANGAN load() di sini — itu yang bikin pesan ilang. Pertahankan bubble & tandai gagal.
      console.error("[Mira] gagal kirim:", err);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === optimisticId
            ? { ...m, metadata: { ...(m.metadata ?? {}), failed: true } }
            : m
        )
      );
    } finally {
      setSending(false);
      textRef.current?.focus();
    }
  }

  function onKey(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  }

  // Group pesan per tanggal untuk separator
  const grouped: { key: string; iso: string; items: MiraMsg[] }[] = [];
  for (const m of messages) {
    const k = dayKey(m.created_at);
    const last = grouped[grouped.length - 1];
    if (!last || last.key !== k) {
      grouped.push({ key: k, iso: m.created_at, items: [m] });
    } else {
      last.items.push(m);
    }
  }

  // Tombol hanya tampil di pesan terakhir, dan hanya kalau itu dari Mira.
  // Tombol di pesan lama otomatis hilang supaya tidak diklik ulang.
  const lastMsg = messages[messages.length - 1];
  const activeOptionsId = lastMsg && lastMsg.role === "assistant" ? lastMsg.id : null;

  return (
    <div
      className="relative flex flex-col h-full bg-[color:var(--surface-app)]"
      onDragOver={onDragOver}
      onDragLeave={onDragLeave}
      onDrop={onDrop}
    >
      {/* Overlay drag & drop — muncul saat file diseret ke atas area chat */}
      {dragActive && (
        <div className="absolute inset-0 z-30 flex items-center justify-center bg-slate-900/10 backdrop-blur-[1px] pointer-events-none">
          <div className="rounded-2xl border-2 border-dashed border-[color:var(--brand-600)] bg-white/95 px-6 py-5 text-center shadow-lg">
            <div className="mx-auto mb-2 flex h-12 w-12 items-center justify-center rounded-full bg-[color:var(--brand-50)] text-[color:var(--brand-700)]">
              <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" y1="15" x2="12" y2="3" />
              </svg>
            </div>
            <div className="text-[15px] font-semibold text-slate-900">Lepaskan file di sini</div>
            <div className="text-[12.5px] text-slate-500">Gambar, video, atau dokumen akan dilampirkan ke Mira</div>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="bg-white border-b border-[color:var(--border-default)] px-3 md:px-4 py-2.5 flex items-center gap-3 shrink-0 min-h-[60px]">
        <button
          type="button"
          onClick={() => router.push("/")}
          className="md:hidden w-9 h-9 rounded-full hover:bg-slate-100 text-slate-500 hover:text-slate-900 flex items-center justify-center -ml-1"
          aria-label="Kembali"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="19" y1="12" x2="5" y2="12" />
            <polyline points="12 19 5 12 12 5" />
          </svg>
        </button>
        <MiraAvatar size={40} />
        <div className="flex-1 min-w-0">
          <div className="flex items-center">
            <div className="text-[15px] font-semibold text-slate-900 truncate">Mira</div>
            <MiraBadge />
          </div>
          <div className="text-[12px] text-slate-500 truncate">CFO AI · menilai pengajuan dana</div>
        </div>
      </div>

      {/* Chat area */}
      <div
        ref={scrollerRef}
        onScroll={(e) => {
          if (e.currentTarget.scrollTop < 80) loadOlder();
        }}
        className="flex-1 overflow-y-auto chat-wallpaper px-3 md:px-6 py-3"
      >
        {loading ? (
          <MessageListSkeleton rows={6} />
        ) : messages.length === 0 ? (
          <div className="h-full flex items-center justify-center">
            <EmptyState
              icon={
                <img src="/mira-avatar.png" alt="Mira" className="w-10 h-10 rounded-full object-cover" />
              }
              title="Halo! Saya Mira."
              subtitle={
                "Saya menilai pengajuan dana (ACC/TOLAK/eskalasi) berdasarkan data kas, budget, dan histori. " +
                "Saya TIDAK mencairkan uang — itu Purchasing. Mulai dengan: \"Ajukan Rp 300.000 kategori ATK untuk beli kertas & tinta.\""
              }
              size="sm"
            />
          </div>
        ) : (
          <>
            {hasMore && (
              <div className="flex justify-center py-2">
                <button
                  type="button"
                  onClick={loadOlder}
                  disabled={loadingMore}
                  className="text-[12.5px] font-medium text-[color:var(--brand-700)] bg-white ring-1 ring-[color:var(--border-default)] rounded-full px-3 py-1 hover:bg-slate-50 disabled:opacity-50 transition"
                >
                  {loadingMore ? "Memuat…" : "Muat pesan lebih lama"}
                </button>
              </div>
            )}
            {grouped.map((g) => (
              <div key={g.key}>
                <div className="flex justify-center my-3">
                  <span className="bg-white ring-1 ring-[color:var(--border-default)] text-slate-600 text-[11px] font-medium px-3 py-1 rounded-full">
                    {formatDateSeparator(g.iso)}
                  </span>
                </div>
                {g.items.map((m, i) => {
                  const mine = m.role === "user";
                  const prev = g.items[i - 1];
                  const consecutive = prev && prev.role === m.role;
                  const parsed = mine
                    ? { text: m.content, options: [] as MiraOption[] }
                    : parseMiraOptions(m.content);
                  const showOptions =
                    m.id === activeOptionsId && parsed.options.length > 0 && !sending;
                  const canReply = !m.id.startsWith("optimistic-");
                  const replyTo = m.metadata?.reply_to as
                    | { id: string; role: "user" | "assistant" | "system"; excerpt: string }
                    | undefined;
                  return (
                    <div
                      key={m.id}
                      className={`flex ${mine ? "justify-end" : "justify-start"} ${consecutive ? "mt-[2px]" : "mt-2"} group`}
                    >
                      {!mine && !consecutive && (
                        <div className="mr-2 self-end"><MiraAvatar size={28} /></div>
                      )}
                      {!mine && consecutive && <div className="w-[36px] shrink-0" aria-hidden />}
                      <div
                        className="relative max-w-[85%] md:max-w-[70%]"
                        onTouchStart={(e) => handleTouchStart(e, m)}
                        onTouchEnd={cancelLongPress}
                        onTouchMove={cancelLongPress}
                        onTouchCancel={cancelLongPress}
                        onContextMenu={(e) => {
                          if (m.id.startsWith("optimistic-")) return;
                          e.preventDefault();
                          setCtxMenu({ x: e.clientX, y: e.clientY, msg: m });
                        }}
                      >
                        {canReply && (
                          <button
                            type="button"
                            onClick={() => startReply(m)}
                            className={`absolute top-1 ${mine ? "-left-7" : "-right-7"} w-6 h-6 rounded-full bg-white shadow-md ring-1 ring-slate-200 text-slate-500 hover:text-[color:var(--brand-700)] opacity-0 group-hover:opacity-100 focus:opacity-100 transition items-center justify-center hidden md:flex`}
                            aria-label="Balas pesan"
                            title="Balas"
                          >
                            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                              <polyline points="9 17 4 12 9 7" />
                              <path d="M20 18v-2a4 4 0 0 0-4-4H4" />
                            </svg>
                          </button>
                        )}
                        <div
                          id={`mira-msg-${m.id}`}
                          className={`px-3 py-2 rounded-[inherit] transition ${mine ? "bubble-out" : "bubble-in ring-1 ring-[color:var(--bubble-in-ring)]"}`}
                          style={{
                            borderRadius: mine
                              ? consecutive
                                ? "18px 6px 18px 18px"
                                : "18px 18px 6px 18px"
                              : consecutive
                                ? "6px 18px 18px 18px"
                                : "18px 18px 18px 6px",
                          }}
                        >
                          {replyTo && (
                            <button
                              type="button"
                              onClick={() => scrollToMsg(replyTo.id)}
                              className={`block w-full text-left mb-1.5 pl-2 pr-2 py-1 rounded-md border-l-4 ${mine ? "bg-white/15 border-white/80" : "bg-[color:var(--brand-50)] border-[color:var(--brand-600)]"}`}
                            >
                              <div className={`text-[11.5px] font-semibold ${mine ? "text-white/90" : "text-[color:var(--brand-700)]"}`}>
                                {replyTo.role === "assistant" ? "Mira" : "Kamu"}
                              </div>
                              <div className={`text-[12.5px] leading-tight line-clamp-2 ${mine ? "text-white/80" : "text-slate-600"}`}>
                                {replyTo.excerpt || "📷 Gambar"}
                              </div>
                            </button>
                          )}
                          {Array.isArray((m.metadata as any)?.attachments) && (m.metadata as any).attachments.length > 0 ? (
                            <div className="mb-1.5 flex flex-col gap-1.5">
                              {(m.metadata as any).attachments.map((a: any, ai: number) => {
                                const kind: AttKind = a.kind ?? "other";
                                if (kind === "image" && a.url) {
                                  return <button key={ai} type="button" onClick={() => setLightboxUrl(a.url)} className="block"><img src={a.url} alt="" className="max-w-full max-h-64 rounded-lg object-cover cursor-pointer" /></button>;
                                }
                                if (kind === "video" && a.url) {
                                  return <video key={ai} src={a.url} controls className="max-w-full max-h-64 rounded-lg" />;
                                }
                                return (
                                  <a
                                    key={ai}
                                    href={a.url ?? "#"}
                                    target="_blank"
                                    rel="noreferrer"
                                    className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-[12.5px] ${mine ? "bg-white/20 text-white" : "bg-black/5 text-slate-700"}`}
                                  >
                                    <span className="font-semibold text-[10px] px-1.5 py-0.5 rounded bg-black/20">{fileBadge(kind)}</span>
                                    <span className="truncate">{a.name ?? "lampiran"}</span>
                                  </a>
                                );
                              })}
                            </div>
                          ) : m.metadata?.image_url ? (
                            <button type="button" onClick={() => setLightboxUrl(m.metadata!.image_url)} className="block mb-1.5">
                              <img
                                src={m.metadata.image_url}
                                alt=""
                                className="max-w-full max-h-64 rounded-lg object-cover cursor-pointer"
                              />
                            </button>
                          ) : null}
                          {parsed.text && (
                            <div className="text-[14.5px] leading-[1.45] whitespace-pre-wrap break-words">
                              {renderContent(parsed.text)}
                            </div>
                          )}
                          {!mine && m.metadata?.chart ? <MiraChart raw={m.metadata.chart} /> : null}
                          {showOptions && (
                            <div className="mt-2 flex flex-wrap gap-1.5">
                              {parsed.options.map((opt) => (
                                <button
                                  key={opt.value}
                                  type="button"
                                  onClick={() => send(opt.value)}
                                  disabled={sending}
                                  className="rounded-full border border-[color:var(--brand-600)] bg-white px-3 py-1 text-[13px] font-medium text-[color:var(--brand-700)] hover:bg-[color:var(--brand-50)] active:scale-95 disabled:opacity-50 disabled:cursor-not-allowed transition"
                                >
                                  {opt.label}
                                </button>
                              ))}
                            </div>
                          )}
                          <div className={`text-[10.5px] mt-1 text-right ${mine ? "text-white/80" : "text-slate-500"}`}>
                            {m.metadata?.failed ? (
                              <span className="text-amber-200 font-semibold">⚠ Gagal terkirim</span>
                            ) : (
                              formatTime(m.created_at)
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
            <div ref={bottomRef} />
          </>
        )}
        {sending && (
          <div className="flex justify-start mt-2">
            <div className="mr-2 self-end"><MiraAvatar size={28} /></div>
            <div className="bubble-in ring-1 ring-[color:var(--bubble-in-ring)] px-3 py-2 rounded-[18px_18px_18px_6px]">
              <div className="flex gap-1 items-center">
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-pulse" />
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-pulse [animation-delay:150ms]" />
                <span className="w-1.5 h-1.5 rounded-full bg-slate-400 animate-pulse [animation-delay:300ms]" />
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Composer */}
      <div className="bg-white border-t border-[color:var(--border-default)] px-3 md:px-4 py-2.5 shrink-0">
        {replyingTo && (
          <div className="mb-2 flex items-stretch gap-2 bg-[color:var(--surface-sunken)] rounded-xl p-2 border-l-4 border-[color:var(--brand-600)]">
            <div className="flex-1 min-w-0">
              <div className="text-[11.5px] font-semibold text-[color:var(--brand-700)]">
                Balas {replyingTo.role === "assistant" ? "Mira" : "Kamu"}
              </div>
              <div className="text-[12.5px] text-slate-600 truncate">
                {replyingTo.excerpt || "📷 Gambar"}
              </div>
            </div>
            <button
              type="button"
              onClick={() => setReplyingTo(null)}
              className="px-2 text-slate-400 hover:text-red-500"
              title="Batalkan balasan"
              aria-label="Batalkan balasan"
            >
              ✕
            </button>
          </div>
        )}
        {atts.length > 0 && (
          <div className="mb-2 flex flex-wrap gap-2">
            {atts.map((a, i) => (
              <div
                key={i}
                className="relative flex items-center gap-2 bg-[color:var(--surface-sunken)] rounded-xl p-2 pr-7 max-w-[220px]"
              >
                {a.kind === "image" && a.previewUrl ? (
                  <img src={a.previewUrl} alt="" className="w-12 h-12 rounded-md object-cover shrink-0" />
                ) : a.kind === "video" && a.previewUrl ? (
                  <video src={a.previewUrl} muted className="w-12 h-12 rounded-md object-cover shrink-0" />
                ) : (
                  <div className="w-12 h-12 rounded-md bg-slate-200 flex items-center justify-center text-slate-500 text-[11px] font-semibold shrink-0">
                    {fileBadge(a.kind)}
                  </div>
                )}
                <span className="min-w-0 truncate text-[12.5px] text-slate-600">{a.file.name}</span>
                <button
                  type="button"
                  onClick={() => removeAtt(i)}
                  className="absolute top-1 right-1 w-5 h-5 rounded-full bg-black/40 text-white text-[11px] flex items-center justify-center hover:bg-red-500 transition"
                  title="Hapus lampiran"
                  aria-label="Hapus lampiran"
                >
                  ✕
                </button>
              </div>
            ))}
          </div>
        )}
        <input ref={fileRef} type="file" multiple hidden onChange={onFileChosen} />
        <div className="flex items-end gap-2">
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={sending || uploading}
            className="w-11 h-11 shrink-0 rounded-full hover:bg-slate-100 flex items-center justify-center text-slate-500 hover:text-slate-700 disabled:opacity-40 transition"
            title="Lampirkan file"
            aria-label="Lampirkan file"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <path d="M21.44 11.05l-9.19 9.19a6 6 0 01-8.49-8.49l9.19-9.19a4 4 0 015.66 5.66L9.42 17.4a2 2 0 01-2.83-2.83l8.49-8.49" />
            </svg>
          </button>
          <div className="flex-1 bg-[color:var(--surface-sunken)] rounded-[22px] focus-within:bg-white focus-within:ring-2 focus-within:ring-[color:var(--ring-brand)] transition-colors">
            <textarea
              ref={textRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKey}
              placeholder="Tanya Mira atau ajukan dana..."
              rows={1}
              className="w-full bg-transparent outline-none resize-none px-4 py-2.5 text-[14.5px] max-h-32"
              style={{ scrollbarWidth: "thin" }}
              disabled={sending}
            />
          </div>
          <button
            type="button"
            onClick={() => send()}
            disabled={(!input.trim() && atts.length === 0) || sending || uploading}
            className="w-11 h-11 rounded-full bg-[color:var(--brand-600)] hover:bg-[color:var(--brand-700)] disabled:opacity-50 disabled:cursor-not-allowed active:scale-95 text-white shadow-sm flex items-center justify-center transition"
            title="Kirim"
            aria-label="Kirim"
          >
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor">
              <path d="M2 21l21-9L2 3v7l15 2-15 2v7z" />
            </svg>
          </button>
        </div>
      </div>

      {lightboxUrl && (
        <Lightbox
          url={lightboxUrl}
          onClose={() => setLightboxUrl(null)}
        />
      )}

      {ctxMenu && (
        <ContextMenu
          x={ctxMenu.x}
          y={ctxMenu.y}
          items={ctxItems(ctxMenu.msg)}
          onPick={(a) => onCtxPick(a, ctxMenu.msg)}
          onClose={() => setCtxMenu(null)}
        />
      )}

      {forwardPayload && (
        <ForwardModal
          payloads={forwardPayload}
          onClose={() => setForwardPayload(null)}
          onDone={() => setForwardPayload(null)}
        />
      )}
    </div>
  );
}