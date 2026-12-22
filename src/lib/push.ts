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
    // BATCH 4b: set channel + small icon + color + heads-up di payload FCM.
    //   - channelId HARUS sama dgn channel yang dibikin di PushRegister
    //     (`solit_chat_messages`). Kalau channel udah ada di APK, importance-nya
    //     ngikut channel (HIGH) — notificationPriority di sini jadi hint.
    //   - icon = nama drawable di APK (res/drawable/ic_stat_notif).
    //     Silhouette putih transparan — Android cuma pakai alpha-nya.
    //   - color = tint ikon di status bar (brand teal Solit).
    //   - defaultVibrateTimings: true → getar pakai pattern default sistem.
    const resp = await messaging.sendEachForMulticast({
      tokens,
      notification: { title: payload.title, body: payload.body.slice(0, 200) },
      data: sanitizeData(payload.data),
      android: {
        priority: "high",
        notification: {
          sound: "default",
          tag: uniqueTag,
          channelId: "solit_chat_messages",
          icon: "ic_stat_notif",
          color: "#0E7490",
          // firebase-admin SDK pakai field `priority` dgn value lowercase
          // ('max' = PRIORITY_MAX di FCM REST). JANGAN keliru sama
          // android.priority di atas — itu FCM transport priority (delivery),
          // yang di sini adalah notification display priority ke user.
          priority: "max",
          defaultVibrateTimings: true,
        },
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