import { getFirebaseMessaging } from "./firebaseAdmin";
import { supabaseAdmin } from "./supabaseAdmin";

type PushPayload = {
  title: string;
  body: string;
  data?: Record<string, string>;
};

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
    if (!messaging || userIds.length === 0) return;

    const { data: rows } = await supabaseAdmin
      .from("device_tokens")
      .select("token")
      .in("user_id", userIds);

    const tokens = (rows ?? [])
      .map((r: any) => r.token as string)
      .filter(Boolean);
    if (tokens.length === 0) return;

    // Tag unik per pesan → Android tidak menimpa/menggabung jadi 1 notif (poin 7).
    const uniqueTag = `solit-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const resp = await messaging.sendEachForMulticast({
      tokens,
      notification: { title: payload.title, body: payload.body.slice(0, 200) },
      data: sanitizeData(payload.data),
      android: {
        priority: "high",
        notification: { sound: "default", tag: uniqueTag },
      },
    });

    const stale: string[] = [];
    resp.responses.forEach((r, i) => {
      if (!r.success) {
        const code = r.error?.code;
        if (
          code === "messaging/registration-token-not-registered" ||
          code === "messaging/invalid-registration-token"
        ) {
          stale.push(tokens[i]);
        }
      }
    });
    if (stale.length > 0) {
      await supabaseAdmin.from("device_tokens").delete().in("token", stale);
    }
  } catch (e) {
    console.error("[push] gagal kirim:", e);
  }
}