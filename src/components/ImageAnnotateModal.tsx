"use client";
import { useRef, useState } from "react";

type Tool = "select" | "text" | "line" | "rect" | "circle";
type ShapeKind = "line" | "rect" | "circle";

type TextItem = {
  id: string;
  text: string;
  xPct: number; // titik tengah, 0-100 relatif foto
  yPct: number;
  color: string;
  size: number; // px relatif ukuran tampil
};

type ShapeItem = {
  id: string;
  kind: ShapeKind;
  color: string;
  stroke: number; // px relatif ukuran tampil
  x1: number; // 0-100
  y1: number;
  x2: number;
  y2: number;
};

type Props = {
  src: string;
  onCancel: () => void;
  onDone: (blob: Blob) => void;
};

const COLORS = ["#ffffff", "#000000", "#ef4444", "#f59e0b", "#22c55e", "#0891b2", "#6366f1"];

function genId() {
  return `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}
function isShapeTool(t: Tool): t is ShapeKind {
  return t === "line" || t === "rect" || t === "circle";
}
const clampPct = (n: number) => Math.max(0, Math.min(100, n));

export default function ImageAnnotateModal({ src, onCancel, onDone }: Props) {
  const stageRef = useRef<HTMLDivElement>(null);
  const imgRef = useRef<HTMLImageElement>(null);

  const [tool, setTool] = useState<Tool>("select");
  const [texts, setTexts] = useState<TextItem[]>([]);
  const [shapes, setShapes] = useState<ShapeItem[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [color, setColor] = useState("#ef4444");
  const [textSize, setTextSize] = useState(28);
  const [stroke, setStroke] = useState(4);
  const [busy, setBusy] = useState(false);

  const selText = texts.find((t) => t.id === selectedId) ?? null;
  const selShape = shapes.find((s) => s.id === selectedId) ?? null;

  // ---------- Teks ----------
  function addText() {
    const id = genId();
    setTexts((p) => [...p, { id, text: "Teks", xPct: 50, yPct: 50, color, size: textSize }]);
    setSelectedId(id);
    setTool("select");
  }
  function updateText(patch: Partial<TextItem>) {
    if (!selText) return;
    setTexts((p) => p.map((t) => (t.id === selText.id ? { ...t, ...patch } : t)));
  }
  function startDragText(e: React.PointerEvent, t: TextItem) {
    e.stopPropagation();
    e.preventDefault();
    setSelectedId(t.id);
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY, ox = t.xPct, oy = t.yPct;
    function move(ev: PointerEvent) {
      const nx = clampPct(ox + ((ev.clientX - sx) / rect.width) * 100);
      const ny = clampPct(oy + ((ev.clientY - sy) / rect.height) * 100);
      setTexts((p) => p.map((it) => (it.id === t.id ? { ...it, xPct: nx, yPct: ny } : it)));
    }
    function up() {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  // ---------- Bentuk ----------
  function updateShape(patch: Partial<ShapeItem>) {
    if (!selShape) return;
    setShapes((p) => p.map((s) => (s.id === selShape.id ? { ...s, ...patch } : s)));
  }
  function startDrawShape(e: React.PointerEvent) {
    if (!isShapeTool(tool)) return;
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const x0 = clampPct(((e.clientX - rect.left) / rect.width) * 100);
    const y0 = clampPct(((e.clientY - rect.top) / rect.height) * 100);
    const id = genId();
    const kind = tool;
    setShapes((p) => [...p, { id, kind, color, stroke, x1: x0, y1: y0, x2: x0, y2: y0 }]);
    setSelectedId(id);
    function move(ev: PointerEvent) {
      const nx = clampPct(((ev.clientX - rect.left) / rect.width) * 100);
      const ny = clampPct(((ev.clientY - rect.top) / rect.height) * 100);
      setShapes((p) => p.map((s) => (s.id === id ? { ...s, x2: nx, y2: ny } : s)));
    }
    function up() {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      setTool("select");
      // buang kalau cuma ketuk (nyaris nggak ada ukurannya)
      setShapes((p) =>
        p.filter((s) => s.id !== id || Math.abs(s.x2 - s.x1) > 1 || Math.abs(s.y2 - s.y1) > 1)
      );
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }
  function startMoveShape(e: React.PointerEvent, s: ShapeItem) {
    if (tool !== "select") return;
    e.stopPropagation();
    e.preventDefault();
    setSelectedId(s.id);
    const stage = stageRef.current;
    if (!stage) return;
    const rect = stage.getBoundingClientRect();
    const sx = e.clientX, sy = e.clientY;
    const o = { x1: s.x1, y1: s.y1, x2: s.x2, y2: s.y2 };
    function move(ev: PointerEvent) {
      const dx = ((ev.clientX - sx) / rect.width) * 100;
      const dy = ((ev.clientY - sy) / rect.height) * 100;
      setShapes((p) =>
        p.map((it) =>
          it.id === s.id
            ? {
                ...it,
                x1: clampPct(o.x1 + dx),
                y1: clampPct(o.y1 + dy),
                x2: clampPct(o.x2 + dx),
                y2: clampPct(o.y2 + dy),
              }
            : it
        )
      );
    }
    function up() {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
  }

  function removeSelected() {
    if (!selectedId) return;
    setTexts((p) => p.filter((t) => t.id !== selectedId));
    setShapes((p) => p.filter((s) => s.id !== selectedId));
    setSelectedId(null);
  }

  function pickColor(c: string) {
    setColor(c);
    if (selText) updateText({ color: c });
    else if (selShape) updateShape({ color: c });
  }

  function onStageDown(e: React.PointerEvent) {
    if (isShapeTool(tool)) startDrawShape(e);
    else setSelectedId(null);
  }

  // ---------- Export ----------
  async function exportImage() {
    const img = imgRef.current;
    if (!img) return;
    setBusy(true);
    try {
      const nw = img.naturalWidth || img.clientWidth;
      const nh = img.naturalHeight || img.clientHeight;
      const canvas = document.createElement("canvas");
      canvas.width = nw;
      canvas.height = nh;
      const ctx = canvas.getContext("2d");
      if (!ctx) throw new Error("Canvas tidak didukung");
      ctx.drawImage(img, 0, 0, nw, nh);
      const scale = nw / (img.clientWidth || nw);

      // bentuk dulu
      shapes.forEach((s) => {
        ctx.strokeStyle = s.color;
        ctx.lineWidth = Math.max(1, s.stroke * scale);
        ctx.lineCap = "round";
        const x1 = (s.x1 / 100) * nw, y1 = (s.y1 / 100) * nh;
        const x2 = (s.x2 / 100) * nw, y2 = (s.y2 / 100) * nh;
        ctx.beginPath();
        if (s.kind === "line") {
          ctx.moveTo(x1, y1);
          ctx.lineTo(x2, y2);
        } else if (s.kind === "rect") {
          ctx.rect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1));
        } else {
          const cx = (x1 + x2) / 2, cy = (y1 + y2) / 2;
          const rx = Math.abs(x2 - x1) / 2, ry = Math.abs(y2 - y1) / 2;
          if (rx > 0 && ry > 0) ctx.ellipse(cx, cy, rx, ry, 0, 0, Math.PI * 2);
        }
        ctx.stroke();
      });

      // teks di atas
      texts.forEach((t) => {
        if (!t.text.trim()) return;
        const fs = t.size * scale;
        ctx.font = `bold ${fs}px system-ui, sans-serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        ctx.lineWidth = Math.max(2, fs * 0.08);
        ctx.strokeStyle = t.color === "#000000" ? "rgba(255,255,255,0.65)" : "rgba(0,0,0,0.45)";
        ctx.fillStyle = t.color;
        const x = (t.xPct / 100) * nw, y = (t.yPct / 100) * nh;
        ctx.strokeText(t.text, x, y);
        ctx.fillText(t.text, x, y);
      });

      const blob = await new Promise<Blob>((resolve, reject) =>
        canvas.toBlob(
          (b) => (b ? resolve(b) : reject(new Error("Gagal membuat gambar"))),
          "image/jpeg",
          0.92
        )
      );
      onDone(blob);
    } finally {
      setBusy(false);
    }
  }

  // ---------- Render ----------
  function renderShape(s: ShapeItem) {
    const minX = Math.min(s.x1, s.x2), minY = Math.min(s.y1, s.y2);
    const w = Math.abs(s.x2 - s.x1), h = Math.abs(s.y2 - s.y1);
    const cx = (s.x1 + s.x2) / 2, cy = (s.y1 + s.y2) / 2;
    const vis = {
      stroke: s.color,
      strokeWidth: s.stroke,
      fill: "none",
      vectorEffect: "non-scaling-stroke" as const,
      strokeLinecap: "round" as const,
    };
    const hitPE: React.CSSProperties["pointerEvents"] =
      tool === "select" ? (s.kind === "line" ? "stroke" : "all") : "none";
    const hit = {
      stroke: "transparent",
      strokeWidth: 18,
      fill: s.kind === "line" ? "none" : "transparent",
      vectorEffect: "non-scaling-stroke" as const,
      style: { pointerEvents: hitPE, cursor: "move" as const },
      onPointerDown: (e: React.PointerEvent) => startMoveShape(e, s),
    };
    return (
      <g key={s.id}>
        {s.kind === "line" && (
          <>
            <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} {...vis} />
            <line x1={s.x1} y1={s.y1} x2={s.x2} y2={s.y2} {...hit} />
          </>
        )}
        {s.kind === "rect" && (
          <>
            <rect x={minX} y={minY} width={w} height={h} {...vis} />
            <rect x={minX} y={minY} width={w} height={h} {...hit} />
          </>
        )}
        {s.kind === "circle" && (
          <>
            <ellipse cx={cx} cy={cy} rx={w / 2} ry={h / 2} {...vis} />
            <ellipse cx={cx} cy={cy} rx={w / 2} ry={h / 2} {...hit} />
          </>
        )}
        {selectedId === s.id && (
          <rect
            x={minX}
            y={minY}
            width={w}
            height={h}
            fill="none"
            stroke="#ffffff"
            strokeWidth={1}
            strokeDasharray="2 2"
            vectorEffect="non-scaling-stroke"
            style={{ pointerEvents: "none" }}
          />
        )}
      </g>
    );
  }

  const toolBtn = (key: Tool, label: string) => (
    <button
      type="button"
      onClick={() => {
        if (key === "text") addText();
        else {
          setTool(key);
          setSelectedId(null);
        }
      }}
      className={`flex-1 py-1.5 rounded-lg text-xs font-medium transition ${
        (key === "text" ? false : tool === key) ? "bg-[#0891b2] text-white" : "bg-white/10 text-white/80 hover:bg-white/20"
      }`}
    >
      {label}
    </button>
  );

  return (
    <div className="fixed inset-0 z-[60] bg-black/90 flex flex-col">
      {/* Top bar */}
      <div className="flex items-center justify-between px-3 py-2 text-white">
        <button
          type="button"
          onClick={onCancel}
          className="w-10 h-10 rounded-full hover:bg-white/10 flex items-center justify-center"
          aria-label="Batal"
        >
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
        <div className="text-sm font-medium">Edit Foto</div>
        <button
          type="button"
          onClick={exportImage}
          disabled={busy}
          className="px-4 h-9 rounded-full bg-[#0891b2] hover:bg-[#0e7490] text-white text-sm font-medium disabled:opacity-50"
        >
          {busy ? "..." : "Selesai"}
        </button>
      </div>

      {/* Stage */}
      <div className="flex-1 flex items-center justify-center overflow-hidden px-2">
        <div
          ref={stageRef}
          onPointerDown={onStageDown}
          className="relative inline-block"
          style={{ touchAction: "none" }}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            ref={imgRef}
            src={src}
            alt=""
            draggable={false}
            className="block max-h-[62vh] max-w-full select-none"
          />
          {/* Overlay bentuk */}
          <svg
            className="absolute inset-0 w-full h-full"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
            style={{ pointerEvents: "none" }}
          >
            {shapes.map(renderShape)}
          </svg>
          {/* Overlay teks */}
          {texts.map((t) => (
            <div
              key={t.id}
              onPointerDown={(e) => startDragText(e, t)}
              className={`absolute cursor-move whitespace-pre select-none leading-none ${
                selectedId === t.id ? "outline outline-2 outline-white/70 rounded" : ""
              }`}
              style={{
                left: `${t.xPct}%`,
                top: `${t.yPct}%`,
                transform: "translate(-50%, -50%)",
                color: t.color,
                fontSize: t.size,
                fontWeight: 700,
                textShadow:
                  t.color === "#000000"
                    ? "0 0 3px rgba(255,255,255,0.65)"
                    : "0 1px 3px rgba(0,0,0,0.6)",
                padding: "2px 4px",
                pointerEvents: tool === "select" ? "auto" : "none",
              }}
            >
              {t.text || " "}
            </div>
          ))}
        </div>
      </div>

      {/* Kontrol */}
      <div className="bg-black/70 text-white px-4 py-3 space-y-3">
        {/* Deret alat */}
        <div className="flex items-center gap-2">
          {toolBtn("text", "Teks")}
          {toolBtn("line", "Garis")}
          {toolBtn("rect", "Kotak")}
          {toolBtn("circle", "Bulat")}
        </div>

        {/* Teks terpilih */}
        {selText && (
          <input
            value={selText.text}
            onChange={(e) => updateText({ text: e.target.value })}
            placeholder="Ketik teks..."
            className="w-full bg-white/10 rounded-lg px-3 py-2 text-sm outline-none placeholder:text-white/50"
          />
        )}

        {/* Warna + ukuran/tebal + hapus */}
        <div className="flex items-center gap-3">
          <div className="flex items-center gap-1.5 flex-1 overflow-x-auto">
            {COLORS.map((c) => (
              <button
                key={c}
                type="button"
                onClick={() => pickColor(c)}
                className={`w-6 h-6 rounded-full shrink-0 ring-2 ${
                  color === c ? "ring-white" : "ring-white/20"
                }`}
                style={{ background: c }}
                aria-label={`warna ${c}`}
              />
            ))}
          </div>

          {selText ? (
            <input
              type="range"
              min={16}
              max={72}
              value={selText.size}
              onChange={(e) => {
                const n = Number(e.target.value);
                setTextSize(n);
                updateText({ size: n });
              }}
              className="w-20 accent-[#06b6d4]"
              aria-label="Ukuran teks"
            />
          ) : (
            <input
              type="range"
              min={2}
              max={20}
              value={selShape ? selShape.stroke : stroke}
              onChange={(e) => {
                const n = Number(e.target.value);
                setStroke(n);
                if (selShape) updateShape({ stroke: n });
              }}
              className="w-20 accent-[#06b6d4]"
              aria-label="Tebal garis"
            />
          )}

          {selectedId && (
            <button
              type="button"
              onClick={removeSelected}
              className="text-red-300 hover:text-red-200 shrink-0"
              aria-label="Hapus"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="3 6 5 6 21 6" />
                <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6" />
              </svg>
            </button>
          )}
        </div>

        <div className="text-[11px] text-white/50">
          {isShapeTool(tool)
            ? "Tarik di foto buat gambar bentuknya."
            : "Pilih alat di atas. Ketuk item buat pilih · geser buat pindah."}
        </div>
      </div>
    </div>
  );
}