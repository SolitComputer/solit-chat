// SATU-SATUNYA pintu Alya ke Solit POS. Hanya GET, hanya lima alamat di bawah.
//
// Token internal: dibuat setelah role user lolos cek Alya, berlaku 60 detik, dan
// memakai role PKL_ACCOUNTING karena di POS role itu bisa melihat Akuntansi tapi
// ditolak saat membuat/mengonfirmasi/mengedit/menghapus jurnal. Token tidak
// boleh masuk log, pesan error, atau respons ke browser.
import { SignJWT } from "jose";
import { getJwtSecret } from "@/lib/auth";
import { canUseAlya } from "@/lib/alya/access";
import { AlyaDataError } from "@/lib/alya/errors";
import type { AlyaActor } from "@/lib/alya/types";

const ENDPOINTS = {
  labaRugi: "/api/akutansi/laba-rugi",
  neraca: "/api/akutansi/neraca",
  bukuBesar: "/api/akutansi/buku-besar",
  jurnal: "/api/akutansi/jurnal",
  jurnalPending: "/api/akutansi/jurnal/pending",
} as const;
export type PosEndpoint = keyof typeof ENDPOINTS;

const TOKEN_TTL_SECONDS = 60;
const TIMEOUT_MS = 30_000;
const POS_PUBLIC_ORIGIN = "https://pos.solit.id";

function getBaseOrigin(): string {
  const raw = process.env.POS_INTERNAL_URL?.trim();
  if (!raw) {
    throw new AlyaDataError(
      "pos_config",
      "Alya belum tersambung ke POS karena POS_INTERNAL_URL belum diisi di server. Hubungi admin."
    );
  }
  let url: URL | null = null;
  try {
    url = new URL(raw);
  } catch {
    url = null;
  }
  const allowed =
    !!url &&
    ((url.protocol === "http:" && url.hostname === "localhost") || url.origin === POS_PUBLIC_ORIGIN) &&
    !url.username && !url.password && url.pathname === "/" && !url.search && !url.hash;
  if (!url || !allowed) {
    throw new AlyaDataError(
      "pos_config",
      "Alya belum tersambung ke POS karena isi POS_INTERNAL_URL di server tidak diizinkan. Hubungi admin."
    );
  }
  return url.origin;
}

function signInternalToken(actor: AlyaActor): Promise<string> {
  return new SignJWT({
    id: actor.id,
    name: "Alya (baca saja)",
    role: "PKL_ACCOUNTING",
    roles: ["PKL_ACCOUNTING"],
  })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime(`${TOKEN_TTL_SECONDS}s`)
    .sign(new TextEncoder().encode(getJwtSecret()));
}

export async function posGet(
  actor: AlyaActor,
  endpoint: PosEndpoint,
  params: { period: string } & Record<string, string>
): Promise<unknown> {
  if (!canUseAlya(actor)) {
    throw new AlyaDataError("forbidden", "Akun ini tidak punya akses ke Alya.");
  }
  const url = new URL(ENDPOINTS[endpoint], getBaseOrigin());
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);

  const startedAt = Date.now();
  const audit = (hasil: string | number) =>
    console.info(
      `[alya] baca POS user=${actor.id} endpoint=${endpoint} periode=${params.period} hasil=${hasil} ms=${Date.now() - startedAt}`
    );

  let res: Response;
  let body: unknown = null;
  try {
    const token = await signInternalToken(actor);
    res = await fetch(url, {
      method: "GET",
      redirect: "manual",
      cache: "no-store",
      headers: { accept: "application/json", cookie: `token=${token}` },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (res.ok) body = await res.json();
  } catch (err) {
    const timeout = err instanceof Error && err.name === "TimeoutError";
    audit(timeout ? "timeout" : "gagal");
    throw new AlyaDataError(
      "pos_down",
      timeout
        ? "POS terlalu lama merespons, jadi datanya belum bisa diambil. Coba lagi beberapa menit lagi."
        : "POS sedang tidak bisa dihubungi, jadi datanya belum bisa diambil. Coba lagi beberapa menit lagi."
    );
  }
  audit(res.status);

  if (res.status === 0 || (res.status >= 300 && res.status < 500)) {
    throw new AlyaDataError(
      "pos_rejected",
      "POS menolak permintaan data dari Alya. Minta admin mengecek hak lihat Akuntansi untuk role PKL_ACCOUNTING di menu Role & Hak Akses."
    );
  }
  const parsed = body as { success?: boolean } | null;
  if (!res.ok || !parsed || parsed.success !== true) {
    throw new AlyaDataError("pos_failed", "POS gagal menyiapkan data yang diminta. Coba lagi beberapa menit lagi.");
  }
  return body;
}

// Bentuk respons POS tidak sesuai harapan → jangan ditebak, anggap gagal.
export function invalidPosData(): AlyaDataError {
  return new AlyaDataError(
    "pos_failed",
    "Data dari POS formatnya tidak dikenali, jadi tidak saya tampilkan. Hubungi admin."
  );
}
