import { getFirebaseMessaging } from "./firebaseAdmin";
import { supabaseAdmin } from "./supabaseAdmin";

type PushPayload = {
  title: string;
  body: string;
  data?: Record<string, string>;
};

// FCM nolak key "reserved" di data payload (from, notification, message_type,
// atau prefix google/gcm). Rename otomatis biar nggak ditolak.
function sanitizeData(data?: Record<string, string>): Record<string, string> {
  const reserved = new Set(["from", "notification", "message_type"]);
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(data ?? {})) {
    const safeKey =
      reserved.has(k) || k.startsWith("google") || k.startsWith("gcm")
        ? `x_${k}`
        : k;
    out[safeKey] = String(v);
  }
  return out;
}

export async function sendPushToUsers(userIds: string[], payload: PushPayload) {
  try {
    const messaging = getFirebaseMessaging();
    if (!messaging) {
      console.warn("[push] messaging null — firebase-admin belum ke-init (cek env/key)");
      return;
    }
    if (userIds.length === 0) {
      console.warn("[push] userIds kosong, skip");
      return;
    }

    const { data: rows, error: qErr } = await supabaseAdmin
      .from("device_tokens")
      .select("token")
      .in("user_id", userIds);

    if (qErr) console.error("[push] query device_tokens error:", qErr.message);

    const tokens = (rows ?? [])
      .map((r: any) => r.token as string)
      .filter(Boolean);

    console.log(`[push] kirim ke ${userIds.length} user -> ketemu ${tokens.length} token`);
    if (tokens.length === 0) {
      console.warn("[push] nggak ada token buat user ini. userIds:", JSON.stringify(userIds));
      return;
    }

    const resp = await messaging.sendEachForMulticast({
      tokens,
      notification: {
        title: payload.title,
        body: payload.body.slice(0, 200),
      },
      data: sanitizeData(payload.data),
      android: { priority: "high", notification: { sound: "default" } },
    });

    console.log(`[push] hasil FCM: success=${resp.successCount} fail=${resp.failureCount}`);

    const stale: string[] = [];
    resp.responses.forEach((r, i) => {
      if (!r.success) {
        console.error(`[push] token[${i}] GAGAL:`, r.error?.code, "-", r.error?.message);
        const code = r.error?.code;
        if (
          code === "messaging/registration-token-not-registered" ||
          code === "messaging/invalid-registration-token"
        ) {
          stale.push(tokens[i]);
        }
      } else {
        console.log(`[push] token[${i}] OK, messageId=${r.messageId}`);
      }
    });
    if (stale.length > 0) {
      console.log(`[push] hapus ${stale.length} token stale`);
      await supabaseAdmin.from("device_tokens").delete().in("token", stale);
    }
  } catch (e) {
    console.error("[push] gagal kirim:", e);
  }
}