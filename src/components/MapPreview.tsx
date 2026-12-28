"use client";
// Peta mini tanpa API key: susun 3x3 tile OpenStreetMap di sekitar koordinat,
// titik lokasi tepat di tengah. Ringan (cuma <img>), tanpa library peta.

const TILE = 256;

type Props = {
  lat: number;
  lng: number;
  height?: number;
  zoom?: number;
  className?: string;
};

export default function MapPreview({ lat, lng, height = 140, zoom = 16, className = "" }: Props) {
  const n = 2 ** zoom;
  const latRad = (lat * Math.PI) / 180;
  const x = ((lng + 180) / 360) * n;
  const y = ((1 - Math.log(Math.tan(latRad) + 1 / Math.cos(latRad)) / Math.PI) / 2) * n;
  const tx = Math.floor(x);
  const ty = Math.floor(y);
  const tiles: { key: string; src: string; dx: number; dy: number }[] = [];
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      const cx = (((tx + i) % n) + n) % n;
      const cy = ty + j;
      if (cy < 0 || cy >= n) continue;
      tiles.push({
        key: `${i}:${j}`,
        src: `https://tile.openstreetmap.org/${zoom}/${cx}/${cy}.png`,
        // posisi tile relatif ke titik lokasi (titik = tengah kontainer)
        dx: (tx + i - x) * TILE,
        dy: (ty + j - y) * TILE,
      });
    }
  }
  return (
    <div className={`relative w-full overflow-hidden bg-slate-200 ${className}`} style={{ height }}>
      {tiles.map((t) => (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          key={t.key}
          src={t.src}
          alt=""
          draggable={false}
          loading="lazy"
          className="absolute max-w-none select-none pointer-events-none"
          style={{ width: TILE, height: TILE, left: `calc(50% + ${t.dx}px)`, top: `calc(50% + ${t.dy}px)` }}
        />
      ))}
      {/* Pin */}
      <svg
        width="30"
        height="30"
        viewBox="0 0 24 24"
        className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-full drop-shadow"
        aria-hidden
      >
        <path d="M12 2a7 7 0 0 0-7 7c0 5 7 13 7 13s7-8 7-13a7 7 0 0 0-7-7Z" fill="#ef4444" stroke="white" strokeWidth="1.5" />
        <circle cx="12" cy="9" r="2.6" fill="white" />
      </svg>
      <div className="absolute bottom-0 right-0 bg-white/80 text-[9px] text-slate-600 px-1 leading-[14px]">© OpenStreetMap</div>
    </div>
  );
}
