import { getFirebaseMessaging } from "./firebaseAdmin";
import { supabaseAdmin } from "./supabaseAdmin";
import { CHAT_BUCKET } from "./storage";

// Info chat untuk notif gaya WhatsApp di APK baru (1 notif per chat, Balas,
// Tandai sudah dibaca). Opsional — kalau tidak diisi, semua token dapat push
// "notification" biasa seperti dulu.
export type PushChat = {
  type: "dm" | "group" | "mira";
  id: string; // dm: id lawan chat (pengirim), group: id grup, mira: "mira"
  name: string; // judul notif: nama pengirim (dm) / nama grup / "Mira"
  avatarPath?: string | null; // storage path ATAU URL penuh; di-sign di sini kalau perlu
  senderName: string; // nama pengirim pesan ini (grup: "Nama: pesan")
  preview: string; // label sama dengan preview daftar chat
  mention?: boolean; // grup: penerima di-@mention / @semua → judul "· Kamu disebut"
};

type PushPayload = {
  title: string;
  body: string;
  data?: Record<string, string>;
  chat?: PushChat;
};

// Nilai device_tokens.notif_style untuk APK yang merakit notif chat sendiri.
export const NATIVE_NOTIF_STYLE = "native_v1";

type TokenRow = { token: string; notif_style: string | null };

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

// Ambil token + gaya notif. Kalau kolom notif_style belum dimigrasi → anggap
// semua token APK lama (push tetap jalan seperti dulu).
async function loadTokens(userIds: string[]): Promise<TokenRow[]> {
  const withStyle = await supabaseAdmin
    .from("device_tokens")
    .select("token, notif_style")
    .in("user_id", userIds);
  if (!withStyle.error) {
    return ((withStyle.data ?? []) as any[])
      .filter((r) => !!r.token)
      .map((r) => ({ token: r.token as string, notif_style: (r.notif_style as string | null) ?? null }));
  }
  const plain = await supabaseAdmin.from("device_tokens").select("token").in("user_id", userIds);
  return ((plain.data ?? []) as any[])
    .filter((r) => !!r.token)
    .map((r) => ({ token: r.token as string, notif_style: null }));
}

async function pruneStale(tokens: string[], resp: { responses: Array<{ success: boolean; error?: { code?: string } }> }) {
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
}

// Foto profil / grup disimpan sebagai path di bucket private → signed URL
// singkat (APK langsung download saat notif dirakit).
async function resolveAvatar(pathOrUrl?: string | null): Promise<string> {
  if (!pathOrUrl) return "";
  if (/^https:\/\//i.test(pathOrUrl)) return pathOrUrl;
  if (/^http:\/\//i.test(pathOrUrl)) return "";
  try {
    const { data } = await supabaseAdmin.storage.from(CHAT_BUCKET).createSignedUrl(pathOrUrl, 3600);
    return data?.signedUrl ?? "";
  } catch {
    return "";
  }
}

// Notif dari Mira (semua type "mira_*") otomatis digabung ke 1 notif chat "Mira".
function chatFor(payload: PushPayload): PushChat | null {
  if (payload.chat) return payload.chat;
  const t = payload.data?.type ?? "";
  if (t.startsWith("mira")) {
    return { type: "mira", id: "mira", name: "Mira", senderName: "Mira", preview: payload.body };
  }
  return null;
}

export async function sendPushToUsers(userIds: string[], payload: PushPayload) {
  try {
    const messaging = getFirebaseMessaging();
    if (!messaging || userIds.length === 0) return;

    const rows = await loadTokens(userIds);
    if (rows.length === 0) return;

    const chat = chatFor(payload);
    // APK baru + push chat → data-only (dirakit APK). Sisanya → format lama.
    const nativeTokens = chat ? rows.filter((r) => r.notif_style === NATIVE_NOTIF_STYLE).map((r) => r.token) : [];
    const legacyTokens = rows.map((r) => r.token).filter((t) => !nativeTokens.includes(t));

    if (legacyTokens.length > 0) {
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
        tokens: legacyTokens,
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
      await pruneStale(legacyTokens, resp);
    }

    if (chat && nativeTokens.length > 0) {
      // Data-only + priority high → tetap sampai saat app di-swipe / HP terkunci;
      // SolitMessagingService di APK yang merakit notif per chat.
      // Isi seperlunya saja: id & tipe chat, nama, avatar, preview, url.
      const url = chat.type === "dm" ? `/dm/${chat.id}` : chat.type === "group" ? `/group/${chat.id}` : "/mira";
      const resp = await messaging.sendEachForMulticast({
        tokens: nativeTokens,
        data: {
          sc_kind: "chat",
          chat_type: chat.type,
          chat_id: chat.id,
          chat_name: chat.name.slice(0, 120),
          sender_name: chat.senderName.slice(0, 120),
          avatar_url: await resolveAvatar(chat.avatarPath),
          preview: (chat.preview || payload.body).slice(0, 500),
          url,
          ...(chat.mention ? { mention: "1" } : {}),
          ts: String(Date.now()),
        },
        android: { priority: "high" },
      });
      await pruneStale(nativeTokens, resp);
    }
  } catch (e) {
    console.error("[push] gagal kirim:", e);
  }
}

// Poin 8: chat sudah dibaca (di perangkat mana pun) → kabari HP user itu
// sendiri (cuma APK baru) supaya notif chat tersebut ikut hilang dari panel.
// Priority normal: tidak menampilkan apa pun, cukup dibersihkan saat HP aktif.
export async function sendChatReadSync(userId: string, chatType: "dm" | "group", chatId: string) {
  try {
    const messaging = getFirebaseMessaging();
    if (!messaging) return;
    const tokens = (await loadTokens([userId]))
      .filter((r) => r.notif_style === NATIVE_NOTIF_STYLE)
      .map((r) => r.token);
    if (tokens.length === 0) return;
    const resp = await messaging.sendEachForMulticast({
      tokens,
      data: { sc_kind: "chat_read", chat_type: chatType, chat_id: chatId },
      android: { priority: "normal" },
    });
    await pruneStale(tokens, resp);
  } catch (e) {
    console.error("[push] gagal kirim read-sync:", e);
  }
}
