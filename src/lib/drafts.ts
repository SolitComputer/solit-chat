"use client";

// Draft pesan ala WA — teks yang udah diketik tapi belum dikirim.
// Disimpan di localStorage per-chat, key: "draft:dm:<id>" / "draft:group:<id>".

const PREFIX = "draft:";

export function draftKeyFor(type: "dm" | "group", id: string): string {
  return `${PREFIX}${type}:${id}`;
}

export function getDraft(key: string): string {
  if (typeof window === "undefined") return "";
  try {
    return localStorage.getItem(key) ?? "";
  } catch {
    return "";
  }
}

// Simpan draft. Kosong → hapus key. Selalu kabarin listener (Sidebar) lewat event.
export function setDraft(key: string, text: string): void {
  if (typeof window === "undefined") return;
  try {
    if (text && text.trim()) localStorage.setItem(key, text);
    else localStorage.removeItem(key);
  } catch {
    /* noop */
  }
  try {
    window.dispatchEvent(new CustomEvent("draftschange"));
  } catch {
    /* noop */
  }
}

// Semua draft sekaligus (buat Sidebar nampilin "Draft: ..." di tiap baris).
export function getAllDrafts(): Record<string, string> {
  const out: Record<string, string> = {};
  if (typeof window === "undefined") return out;
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (k && k.startsWith(PREFIX)) {
        const v = localStorage.getItem(k);
        if (v) out[k] = v;
      }
    }
  } catch {
    /* noop */
  }
  return out;
}