import { cookies } from "next/headers";
import { jwtVerify, SignJWT } from "jose";
import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

// Identitas user — bentuknya sama dengan payload JWT Solit POS.
export interface AuthUser {
  id: string;
  name: string;
  role: string;
  roles: string[];
  shift?: string;
  iat?: number;
}

// JWT_SECRET WAJIB sama persis dengan Solit POS.
export function getJwtSecret(): string {
  const s = process.env.JWT_SECRET;
  if (!s || s.length < 16) {
    throw new Error("JWT_SECRET belum diset / terlalu pendek (min 16 karakter).");
  }
  return s;
}
const getSecret = () => new TextEncoder().encode(getJwtSecret());

// Bikin JWT (HS256) — kompatibel dengan token login Solit POS.
export async function signToken(payload: Record<string, any>): Promise<string> {
  return new SignJWT(payload)
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("7d")
    .sign(getSecret());
}

function normalize(payload: Record<string, any>): AuthUser {
  const roles: string[] =
    Array.isArray(payload.roles) && payload.roles.length > 0
      ? payload.roles
      : [payload.role ?? "CREW_SALES"];
  return {
    id: payload.id,
    name: payload.name,
    role: roles[0],
    roles,
    shift: payload.shift,
    iat: typeof payload.iat === "number" ? payload.iat : undefined,
  };
}

export async function verifyToken(token: string): Promise<AuthUser | null> {
  try {
    const { payload } = await jwtVerify(token, getSecret());
    return normalize(payload as any);
  } catch {
    return null;
  }
}

export async function getCurrentUser(): Promise<AuthUser | null> {
  const store = await cookies();
  const token = store.get("token")?.value;
  if (!token) return null;
  return verifyToken(token);
}

type Handler = (
  req: NextRequest,
  ctx: any,
  user: AuthUser
) => Promise<NextResponse> | NextResponse;

// Pembungkus route — sama pola dengan withAuth di POS.
export function withAuth(handler: Handler) {
  return async (req: NextRequest, ctx: any) => {
    const token = req.cookies.get("token")?.value;
    if (!token) {
      return NextResponse.json({ success: false, message: "Unauthorized" }, { status: 401 });
    }
    const user = await verifyToken(token);
    if (!user) {
      return NextResponse.json({ success: false, message: "Token tidak valid" }, { status: 401 });
    }
    try {
      return await handler(req, ctx, user);
    } catch (err) {
      console.error("[withAuth]", err);
      return NextResponse.json(
        { success: false, message: "Internal error: " + String(err) },
        { status: 500 }
      );
    }
  };
}
