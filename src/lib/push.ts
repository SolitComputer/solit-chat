import { getFirebaseMessaging } from "./firebaseAdmin";
import { supabaseAdmin } from "./supabaseAdmin";

type PushPayload = {
  title: string;
  body: string;
  data?: Record<string, string>;
};

// Kirim FCM push ke semua device_tokens milik user-user tsb.
// Dipanggil fire-and-forget dari API route (jangan await / block response).
// Behavior WhatsApp-like: FCM notification payload otomatis muncul di tray
// pas app background/terkunci, dan diserahkan ke listener pas app foreground.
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

    const resp = await messaging.sendEachForMulticast({
      tokens,
      notification: {
        title: payload.title,
        body: payload.body.slice(0, 200),
      },
      data: payload.data ?? {},
      android: { priority: "high", notification: { sound: "default" } },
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
