import {
  cert,
  getApp,
  getApps,
  initializeApp,
  type App,
} from "firebase-admin/app";
import { getMessaging, type Messaging } from "firebase-admin/messaging";
import { readFileSync } from "fs";

let cachedApp: App | null = null;
let cachedMessaging: Messaging | null = null;

function initApp(): App | null {
  if (cachedApp) return cachedApp;
  try {
    const path = process.env.FIREBASE_SERVICE_ACCOUNT_PATH;
    if (!path) {
      console.warn("[firebaseAdmin] FIREBASE_SERVICE_ACCOUNT_PATH belum di-set — push nonaktif");
      return null;
    }
    const serviceAccount = JSON.parse(readFileSync(path, "utf8"));
    cachedApp = getApps().length > 0 ? getApp() : initializeApp({ credential: cert(serviceAccount) });
    return cachedApp;
  } catch (e) {
    console.error("[firebaseAdmin] init gagal:", e);
    return null;
  }
}

// Singleton Firebase Admin App — null kalau service account belum di-set.
// Caller harus handle null (skip push, jangan error).
export function getFirebaseAdmin(): App | null {
  return initApp();
}

// Messaging instance siap pakai — null kalau Admin belum ter-init.
export function getFirebaseMessaging(): Messaging | null {
  if (cachedMessaging) return cachedMessaging;
  const app = initApp();
  if (!app) return null;
  cachedMessaging = getMessaging(app);
  return cachedMessaging;
}
