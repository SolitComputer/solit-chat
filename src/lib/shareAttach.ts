// Lampiran "Lokasi" & "Kontak" — TANPA kolom DB baru.
// Disimpan di kolom lampiran yang sudah ada:
//   location → attachment_type="location", attachment_url = link Google Maps, attachment_name = label
//   contact  → attachment_type="contact",  attachment_url = link chat (/dm/<userId>), attachment_name = nama
// attachment_url sengaja URL http(s) asli: kalau dibuka di Solit POS (yang belum kenal tipe ini)
// tetap tampil sebagai link yang bisa diklik. File ini pure (tanpa "use client") — aman dipakai server.

const UUID_RE = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i;

export function buildLocationUrl(lat: number, lng: number): string {
  return `https://www.google.com/maps?q=${lat.toFixed(6)},${lng.toFixed(6)}`;
}

// Ambil koordinat dari link Google Maps buatan buildLocationUrl. null kalau format asing.
export function parseLocation(url: string | null | undefined): { lat: number; lng: number } | null {
  if (!url) return null;
  const m = /[?&]q=(-?\d{1,3}(?:\.\d+)?),(-?\d{1,3}(?:\.\d+)?)/.exec(url);
  if (!m) return null;
  const lat = Number(m[1]);
  const lng = Number(m[2]);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return null;
  return { lat, lng };
}

export function buildContactUrl(origin: string, userId: string): string {
  return `${origin.replace(/\/$/, "")}/dm/${userId}`;
}

export function parseContactId(url: string | null | undefined): string | null {
  if (!url) return null;
  const m = /\/dm\/([0-9a-f-]{36})(?:[/?#]|$)/i.exec(url);
  return m && UUID_RE.test(m[1]) ? m[1] : null;
}

// Label pratinjau (sidebar, balasan, pin, push, info pesan) untuk lampiran non-media.
// Dipakai menggantikan fallback lama `📎 ${name ?? "Lampiran"}`.
export function attachFallbackLabel(type: string | null | undefined, name: string | null | undefined): string {
  if (type === "location") return `📍 ${name && name.trim() ? name : "Lokasi"}`;
  if (type === "contact") return `👤 Kontak: ${name && name.trim() ? name : "Karyawan"}`;
  return `📎 ${name ?? "Lampiran"}`;
}
