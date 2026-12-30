import { NextResponse } from "next/server";
import { canUseAlya } from "@/lib/alya/access";
import { runAlyaTurn } from "@/lib/alya/engine";
import { safeErrorMessage } from "@/lib/alya/errors";
import { listMessages, saveMessage } from "@/lib/alya/messages";
import { withAuth } from "@/lib/auth";

export const runtime = "nodejs";

const DEFAULT_LIMIT = 50;
const MAX_LIMIT = 100;
const MAX_BODY_LENGTH = 2000;
const CONTEXT_MESSAGES = 12;

const fail = (message: string, status: number) => NextResponse.json({ success: false, message }, { status });

export const GET = withAuth(async (req, _ctx, user) => {
  if (!canUseAlya(user)) return fail("Alya tidak tersedia untuk akun Anda", 403);
  const limit = Number(req.nextUrl.searchParams.get("limit") ?? DEFAULT_LIMIT);
  const before = req.nextUrl.searchParams.get("before") ?? undefined;
  if (!Number.isInteger(limit) || limit < 1 || limit > MAX_LIMIT || (before && Number.isNaN(Date.parse(before)))) {
    return fail("Parameter tidak valid", 400);
  }
  try {
    return NextResponse.json({ success: true, messages: await listMessages(user.id, limit, before) });
  } catch (err) {
    return fail(safeErrorMessage(err), 500);
  }
});

export const POST = withAuth(async (req, _ctx, user) => {
  if (!canUseAlya(user)) return fail("Alya tidak tersedia untuk akun Anda", 403);
  const payload = await req.json().catch(() => null);
  const body = typeof payload?.body === "string" ? payload.body.trim() : "";
  if (!body) return fail("Pesan kosong", 400);
  if (body.length > MAX_BODY_LENGTH) return fail("Pesan terlalu panjang", 400);
  try {
    const userMessage = await saveMessage(user.id, "user", body);
    const history = await listMessages(user.id, CONTEXT_MESSAGES);
    const { reply, metadata } = await runAlyaTurn({ id: user.id, role: user.role, roles: user.roles }, history);
    const assistantMessage = await saveMessage(user.id, "assistant", reply, metadata);
    return NextResponse.json({ success: true, messages: [userMessage, assistantMessage] });
  } catch (err) {
    return fail(safeErrorMessage(err), 500);
  }
});
