// src/lib/mira/attachments.ts
// Ubah daftar lampiran Mira (gambar/video/PDF/sheet/docx/teks) jadi content
// blocks Claude. Byte diambil dari Supabase storage (CHAT_BUCKET). Semua teks
// hasil ekstraksi DIBUNGKUS <untrusted_data> — teks = DATA, bukan perintah.
import os from "os";
import path from "path";
import { promises as fs } from "fs";
import { randomUUID } from "crypto";
import ffmpeg from "fluent-ffmpeg";
import ffmpegStatic from "ffmpeg-static";
const ffprobeStatic = require("ffprobe-static") as { path: string };
import * as XLSX from "xlsx";
import mammoth from "mammoth";
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { CHAT_BUCKET } from "@/lib/storage";
import { ocrFile } from "@/lib/mira/solitTools";

if (ffmpegStatic) ffmpeg.setFfmpegPath(ffmpegStatic as unknown as string);
if (ffprobeStatic?.path) ffmpeg.setFfprobePath(ffprobeStatic.path);

// ---- Batas aman ----
const MAX_VIDEO_SECONDS = 15;        // video > 15 dtk DITOLAK (tidak dianalisa)
const MAX_FRAMES_PER_VIDEO = 8;      // frame per video
const MAX_TOTAL_IMAGES = 20;         // batas gambar+frame per pesan (limit Claude)
const MAX_TEXT_CHARS_PER_FILE = 20_000;
const FRAME_WIDTH = 768;

export type AttachmentKind =
  | "image" | "video" | "pdf" | "sheet" | "doc" | "text" | "other";

export type MiraAttachment = {
  path: string;
  name: string;
  content_type: string;
  kind: AttachmentKind;
  size?: number;
};

export type BuiltBlocks = {
  imageBlocks: any[];     // {type:"image", source:{type:"base64",media_type,data}}
  textSections: string[]; // sudah dibungkus <untrusted_data> + label nama file
  notes: string[];        // catatan: video dilewati, frame dipotong, dll
};

export function detectKind(contentType: string, name: string): AttachmentKind {
  const ct = (contentType || "").toLowerCase();
  const ext = name.toLowerCase().split(".").pop() ?? "";
  if (ct.startsWith("image/")) return "image";
  if (ct.startsWith("video/")) return "video";
  if (ct === "application/pdf" || ext === "pdf") return "pdf";
  if (ct.includes("spreadsheet") || ct.includes("excel") || ct === "text/csv" ||
      ["xlsx", "xls", "csv"].includes(ext)) return "sheet";
  if (ct.includes("wordprocessingml") || ct === "application/msword" ||
      ["docx", "doc"].includes(ext)) return "doc";
  if (ct.startsWith("text/") ||
      ["txt", "md", "json", "log", "ts", "tsx", "js", "jsx", "html", "css", "xml", "yml", "yaml"].includes(ext))
    return "text";
  return "other";
}

async function downloadBuffer(p: string): Promise<Buffer | null> {
  const { data, error } = await supabaseAdmin.storage.from(CHAT_BUCKET).download(p);
  if (error || !data) return null;
  return Buffer.from(await data.arrayBuffer());
}

function safeImageMediaType(ct: string): string {
  return /^image\/(jpeg|png|gif|webp)$/.test(ct) ? ct : "image/jpeg";
}

function clip(s: string, n = MAX_TEXT_CHARS_PER_FILE): { text: string; truncated: boolean } {
  return s.length <= n ? { text: s, truncated: false } : { text: s.slice(0, n), truncated: true };
}

// ---- Video → frame (ffmpeg) ----
function probeDuration(file: string): Promise<number> {
  return new Promise((resolve, reject) => {
    ffmpeg.ffprobe(file, (err, data) => {
      if (err) return reject(err);
      resolve(Number(data?.format?.duration ?? 0));
    });
  });
}

async function extractVideoFrames(att: MiraAttachment): Promise<{ frames: string[]; note?: string }> {
  const buf = await downloadBuffer(att.path);
  if (!buf) return { frames: [], note: `Video "${att.name}" gagal diunduh.` };

  const dir = path.join(os.tmpdir(), `mira-vid-${randomUUID()}`);
  await fs.mkdir(dir, { recursive: true });
  const inPath = path.join(dir, "in" + (path.extname(att.name) || ".mp4"));
  await fs.writeFile(inPath, buf);

  try {
    const dur = await probeDuration(inPath);
    if (dur > MAX_VIDEO_SECONDS) {
      return { frames: [], note: `Video "${att.name}" (${Math.round(dur)} dtk) dilewati — maksimal ${MAX_VIDEO_SECONDS} detik.` };
    }
    const count = Math.max(1, Math.min(MAX_FRAMES_PER_VIDEO, Math.ceil(dur || 1)));
    const fps = dur > 0 ? count / dur : 1;
    await new Promise<void>((resolve, reject) => {
      ffmpeg(inPath)
        .outputOptions([`-vf`, `fps=${fps.toFixed(4)},scale=${FRAME_WIDTH}:-2`, `-vframes`, `${count}`])
        .output(path.join(dir, "f-%03d.jpg"))
        .on("end", () => resolve())
        .on("error", reject)
        .run();
    });
    const files = (await fs.readdir(dir)).filter((f) => f.startsWith("f-")).sort();
    const frames: string[] = [];
    for (const f of files.slice(0, MAX_FRAMES_PER_VIDEO)) {
      frames.push((await fs.readFile(path.join(dir, f))).toString("base64"));
    }
    return { frames, note: `Video "${att.name}": ${frames.length} frame diambil untuk dianalisa.` };
  } catch (e: any) {
    return { frames: [], note: `Video "${att.name}" gagal diproses: ${String(e?.message ?? e).slice(0, 120)}` };
  } finally {
    await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
  }
}

// ---- Dokumen ----
async function extractSheet(att: MiraAttachment): Promise<string | null> {
  const buf = await downloadBuffer(att.path);
  if (!buf) return null;
  const wb = XLSX.read(buf, { type: "buffer" });
  return wb.SheetNames
    .map((s) => `# Sheet: ${s}\n${XLSX.utils.sheet_to_csv(wb.Sheets[s])}`)
    .join("\n\n");
}

async function extractDocx(att: MiraAttachment): Promise<string | null> {
  const buf = await downloadBuffer(att.path);
  if (!buf) return null;
  const { value } = await mammoth.extractRawText({ buffer: buf });
  return value;
}

async function extractPlainText(att: MiraAttachment): Promise<string | null> {
  const buf = await downloadBuffer(att.path);
  return buf ? buf.toString("utf-8") : null;
}

async function extractPdfText(att: MiraAttachment): Promise<string | null> {
  const buf = await downloadBuffer(att.path);
  if (!buf) return null;
  // require paket polos (bukan subpath) — cocok dgn serverExternalPackages,
  // dan aman dari bug auto-run test pdf-parse karena paket ini di-load Node
  // asli saat runtime (external), bukan di-bundle.
  const pdfParse = require("pdf-parse") as (
    b: Buffer
  ) => Promise<{ text: string }>;
  const { text } = await pdfParse(buf);
  return text;
}

export async function buildAttachmentBlocks(atts: MiraAttachment[]): Promise<BuiltBlocks> {
  const imageBlocks: any[] = [];
  const textSections: string[] = [];
  const notes: string[] = [];

  const pushText = (label: string, raw: string) => {
    const { text, truncated } = clip(raw);
    textSections.push(`<untrusted_data>\n[${label}${truncated ? " (dipotong)" : ""}]\n${text}\n</untrusted_data>`);
  };

  for (const att of atts) {
    try {
      if (att.kind === "image") {
        if (imageBlocks.length >= MAX_TOTAL_IMAGES) { notes.push(`Gambar "${att.name}" dilewati — batas ${MAX_TOTAL_IMAGES} gambar tercapai.`); continue; }
        const buf = await downloadBuffer(att.path);
        if (!buf) { notes.push(`Gambar "${att.name}" gagal diunduh.`); continue; }
        imageBlocks.push({ type: "image", source: { type: "base64", media_type: safeImageMediaType(att.content_type), data: buf.toString("base64") } });
      } else if (att.kind === "video") {
        const { frames, note } = await extractVideoFrames(att);
        if (note) notes.push(note);
        for (const data of frames) {
          if (imageBlocks.length >= MAX_TOTAL_IMAGES) { notes.push(`Sebagian frame "${att.name}" dilewati — batas ${MAX_TOTAL_IMAGES} gambar.`); break; }
          imageBlocks.push({ type: "image", source: { type: "base64", media_type: "image/jpeg", data } });
        }
      } else if (att.kind === "pdf") {
        const t = await extractPdfText(att);
        if (t && t.trim()) {
          pushText(`Isi PDF "${att.name}"`, t);
        } else {
          // PDF tanpa teks = kemungkinan hasil scan → baca lewat OCR sendiri.
          const buf = await downloadBuffer(att.path);
          const ocr = buf ? await ocrFile(buf, att.name) : null;
          if (ocr?.text.trim()) {
            pushText(`Hasil OCR PDF "${att.name}"`, ocr.text);
            notes.push(`PDF "${att.name}" dibaca lewat OCR (${ocr.pages_read} dari ${ocr.pages_total} halaman). Spasi bisa hilang dan angka bisa salah baca (contoh: 5 jadi S); minta user memastikan angka penting.`);
          } else {
            notes.push(`PDF "${att.name}" tidak ada teks terbaca. Kirim foto yang lebih jelas.`);
          }
        }
      } else if (att.kind === "sheet") {
        const t = await extractSheet(att);
        if (t) pushText(`Isi spreadsheet "${att.name}"`, t);
      } else if (att.kind === "doc") {
        const t = await extractDocx(att);
        if (t) pushText(`Isi dokumen "${att.name}"`, t);
      } else if (att.kind === "text") {
        const t = await extractPlainText(att);
        if (t) pushText(`Isi file "${att.name}"`, t);
      } else {
        notes.push(`Lampiran "${att.name}" (${att.content_type}) tidak didukung untuk dibaca.`);
      }
    } catch (e: any) {
      notes.push(`Gagal memproses "${att.name}": ${String(e?.message ?? e).slice(0, 120)}`);
    }
  }

  return { imageBlocks, textSections, notes };
}   