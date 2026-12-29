"use client";
import { useCallback, useState } from "react";
import Cropper from "react-easy-crop";
import type { Area } from "react-easy-crop";

type Props = {
  src: string; // object URL dari file yang dipilih
  onCancel: () => void;
  onCropped: (blob: Blob) => void;
  // Rasio dikunci (mis. 1 = persegi untuk foto profil) → tombol rasio disembunyikan.
  fixedAspect?: number;
  title?: string;
};

const ASPECTS: { label: string; value: number | undefined }[] = [
  { label: "Bebas", value: undefined },
  { label: "1:1", value: 1 },
  { label: "4:3", value: 4 / 3 },
  { label: "16:9", value: 16 / 9 },
];

export default function ImageCropModal({ src, onCancel, onCropped, fixedAspect, title = "Potong Foto" }: Props) {
  const [crop, setCrop] = useState({ x: 0, y: 0 });
  const [zoom, setZoom] = useState(1);
  const [aspect, setAspect] = useState<number | undefined>(fixedAspect);
  const [areaPixels, setAreaPixels] = useState<Area | null>(null);
  const [busy, setBusy] = useState(false);

  const onComplete = useCallback((_: Area, pixels: Area) => {
    setAreaPixels(pixels);
  }, []);

  async function confirm() {
    if (!areaPixels) {
      onCancel();
      return;
    }
    setBusy(true);
    try {
      const blob = await getCroppedBlob(src, areaPixels);
      onCropped(blob);
    } finally {
      setBusy(false);
    }
  }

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
        <div className="text-sm font-medium">{title}</div>
        <button
          type="button"
          onClick={confirm}
          disabled={busy}
          className="px-4 h-9 rounded-full bg-[#0891b2] hover:bg-[#0e7490] text-white text-sm font-medium disabled:opacity-50"
        >
          {busy ? "..." : "Selesai"}
        </button>
      </div>

      {/* Area crop */}
      <div className="relative flex-1">
        <Cropper
          image={src}
          crop={crop}
          zoom={zoom}
          aspect={aspect}
          onCropChange={setCrop}
          onZoomChange={setZoom}
          onCropComplete={onComplete}
          restrictPosition={false}
        />
      </div>

      {/* Kontrol */}
      <div className="px-4 py-3 bg-black/60 text-white space-y-3">
        <div className="flex items-center gap-2">
          <span className="text-xs w-10 shrink-0">Zoom</span>
          <input
            type="range"
            min={1}
            max={3}
            step={0.01}
            value={zoom}
            onChange={(e) => setZoom(Number(e.target.value))}
            className="flex-1 accent-[#06b6d4]"
          />
        </div>
        {fixedAspect === undefined && (
        <div className="flex items-center gap-2 justify-center">
          {ASPECTS.map((a) => (
            <button
              key={a.label}
              type="button"
              onClick={() => setAspect(a.value)}
              className={`px-3 py-1 rounded-full text-xs transition ${
                aspect === a.value ? "bg-[#0891b2] text-white" : "bg-white/15 text-white/80 hover:bg-white/25"
              }`}
            >
              {a.label}
            </button>
          ))}
        </div>
        )}
      </div>
    </div>
  );
}

function createImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.addEventListener("load", () => resolve(img));
    img.addEventListener("error", (e) => reject(e));
    img.setAttribute("crossOrigin", "anonymous");
    img.src = url;
  });
}

async function getCroppedBlob(
  imageSrc: string,
  pixelCrop: { x: number; y: number; width: number; height: number }
): Promise<Blob> {
  const image = await createImage(imageSrc);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(pixelCrop.width));
  canvas.height = Math.max(1, Math.round(pixelCrop.height));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas tidak didukung");
  ctx.drawImage(
    image,
    pixelCrop.x,
    pixelCrop.y,
    pixelCrop.width,
    pixelCrop.height,
    0,
    0,
    pixelCrop.width,
    pixelCrop.height
  );
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (b) => (b ? resolve(b) : reject(new Error("Gagal membuat gambar"))),
      "image/jpeg",
      0.92
    );
  });
}