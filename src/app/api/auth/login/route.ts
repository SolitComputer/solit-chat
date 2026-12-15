import { NextResponse } from "next/server";
import bcrypt from "bcryptjs";
import { createClient } from "@supabase/supabase-js";
import { signToken } from "@/lib/auth";

export const runtime = "nodejs";

const supabaseAdmin = createClient(
  process.env.NEXT_PUBLIC_SUPABASE_URL!,
  process.env.SUPABASE_SERVICE_ROLE_KEY!,
  { auth: { persistSession: false } }
);

const SELECT = "id, name, role, roles, shift, password, password_set, is_active, deleted_at";

function normalizePhone(raw: string): string {
  const d = raw.replace(/\D/g, "");
  if (d.startsWith("62")) return d;
  if (d.startsWith("0")) return "62" + d.slice(1);
  if (d.startsWith("8")) return "62" + d;
  return d;
}

export async function POST(req: Request) {
  try {
    const { identifier, password } = await req.json();
    const id = (identifier ?? "").trim();
    if (!id || !password) {
      return NextResponse.json({ success: false, message: "Nomor/email & password wajib" }, { status: 400 });
    }

    const looksPhone = /^[\d+\s\-()]+$/.test(id) && id.replace(/\D/g, "").length >= 8;
    let user: any = null;

    if (looksPhone) {
      const norm = normalizePhone(id);
      const digits = id.replace(/\D/g, "");
      const withZero = digits.replace(/^62/, "0");
      const [a, b, c] = await Promise.all([
        supabaseAdmin.from("users").select(SELECT).eq("phone_number", norm).maybeSingle(),
        supabaseAdmin.from("users").select(SELECT).eq("phone_number", digits).maybeSingle(),
        supabaseAdmin.from("users").select(SELECT).eq("phone_number", withZero).maybeSingle(),
      ]);
      user = a.data ?? b.data ?? c.data ?? null;
    }
    if (!user) {
      const { data } = await supabaseAdmin.from("users").select(SELECT).eq("email", id).maybeSingle();
      user = data ?? null;
    }

    if (!user) return NextResponse.json({ success: false, message: "Akun tidak ditemukan" }, { status: 400 });
    if (user.is_active === false) return NextResponse.json({ success: false, message: "Akun dinonaktifkan" }, { status: 403 });
    if (user.deleted_at) return NextResponse.json({ success: false, message: "Akun tidak ditemukan" }, { status: 400 });
    if (!user.password_set) return NextResponse.json({ success: false, message: "Set password dulu di Solit POS" }, { status: 400 });

    const ok = await bcrypt.compare(password, user.password);
    if (!ok) return NextResponse.json({ success: false, message: "Password salah" }, { status: 400 });

    const roles = Array.isArray(user.roles) && user.roles.length ? user.roles : [user.role];
    const token = await signToken({ id: user.id, name: user.name, role: roles[0], roles, shift: user.shift ?? "PAGI" });

    const res = NextResponse.json({ success: true, user: { name: user.name, role: roles[0] } });
    res.cookies.set("token", token, {
      httpOnly: true,
      secure: process.env.NODE_ENV === "production",
      sameSite: "lax",
      path: "/",
      domain: process.env.COOKIE_DOMAIN || undefined, // lokal: undefined; prod: .solit.id → SSO
      maxAge: 60 * 60 * 24 * 7,
    });
    return res;
  } catch {
    return NextResponse.json({ success: false, message: "Internal error" }, { status: 500 });
  }
}