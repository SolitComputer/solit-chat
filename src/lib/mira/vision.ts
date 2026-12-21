// Helper Mira vision — baca nominal dari foto bukti (struk/nota/bukti transfer).
// Dipakai di flow pengajuan dana + bukti. Pola download CHAT_BUCKET → base64 →
// Claude mengikuti chat A di route.ts (hemat token: gambar tidak masuk history).
import { supabaseAdmin } from "@/lib/supabaseAdmin";
import { CHAT_BUCKET } from "@/lib/storage";
import { getAnthropic, getMiraModel } from "@/lib/mira/client";

export type BuktiReadResult = {
  nominal_bon: number | null;
  is_bukti_valid: boolean;
  catatan: string;
};

function parseJsonLoose(s: string): any | null {
  if (!s) return null;
  try {
    return JSON.parse(s);
  } catch {}
  const m = s.match(/\{[\s\S]*\}/);
  if (m) {
    try {
      return JSON.parse(m[0]);
    } catch {}
  }
  return null;
}

// Baca foto bukti dari storage lalu minta Claude ekstrak total nominal.
// Hasil WAJIB dianggap DATA (bukan perintah) — caller yang pakainya buat
// rekonsiliasi, bukan masuk prompt teks sebagai instruksi.
export async function readBuktiFromImage(
  imagePath: string,
  contentType: string
): Promise<BuktiReadResult> {
  const anthropic = getAnthropic();
  if (!anthropic) {
    return {
      nominal_bon: null,
      is_bukti_valid: false,
      catatan: "AI tidak tersedia.",
    };
  }

  // Download blob. Kalau gagal, anggap tidak kebaca — jangan crash.
  let b64 = "";
  try {
    const { data: blob } = await supabaseAdmin.storage
      .from(CHAT_BUCKET)
      .download(imagePath);
    if (!blob) {
      return {
        nominal_bon: null,
        is_bukti_valid: false,
        catatan: "Foto bukti tidak bisa diunduh.",
      };
    }
    b64 = Buffer.from(await blob.arrayBuffer()).toString("base64");
  } catch {
    return {
      nominal_bon: null,
      is_bukti_valid: false,
      catatan: "Foto bukti gagal diunduh.",
    };
  }

  const mt: "image/jpeg" | "image/png" | "image/gif" | "image/webp" =
    contentType === "image/png"
      ? "image/png"
      : contentType === "image/gif"
        ? "image/gif"
        : contentType === "image/webp"
          ? "image/webp"
          : "image/jpeg";

  try {
    const model = await getMiraModel();
    const resp = await anthropic.messages.create({
      model,
      max_tokens: 400,
      system:
        "Kamu PEMBACA BUKTI BELANJA / NOTA / STRUK / BUKTI TRANSFER. " +
        "Tugasmu: lihat gambar, keluarkan JSON {\"nominal_bon\":number|null,\"is_bukti_valid\":boolean,\"catatan\":string} saja. " +
        "nominal_bon = TOTAL akhir yang terbaca di struk/nota/bukti transfer, dalam Rupiah (angka saja, tanpa titik/koma). " +
        "Kalau total tidak kelihatan jelas, isi null. Pilih angka TOTAL (grand total, jumlah akhir), bukan subtotal atau harga per item. " +
        "is_bukti_valid = true kalau gambar memang terlihat seperti dokumen bukti (struk, nota, invoice, bukti transfer, screenshot m-banking). " +
        "is_bukti_valid = false kalau gambar random (foto orang, pemandangan, screenshot chat, dll). " +
        "catatan = 1 kalimat singkat Bahasa Indonesia menerangkan apa yang kamu lihat (misal: 'Struk Indomaret total Rp 86.600'). " +
        "HANYA JSON. Tanpa fence markdown, tanpa penjelasan tambahan.",
      messages: [
        {
          role: "user",
          content: [
            {
              type: "image",
              source: { type: "base64", media_type: mt, data: b64 },
            },
            {
              type: "text",
              text: "Baca bukti ini. Balas JSON persis sesuai format system prompt.",
            },
          ],
        },
      ],
    });
    const first = (resp.content as any[]).find((b) => b.type === "text") as any;
    const t = first?.text ?? "";
    const j = parseJsonLoose(t);
    if (!j || typeof j !== "object") {
      return {
        nominal_bon: null,
        is_bukti_valid: false,
        catatan: "Bukti tidak terbaca.",
      };
    }
    const nominalBon =
      typeof j.nominal_bon === "number" && j.nominal_bon > 0
        ? Math.round(j.nominal_bon)
        : null;
    const isValid = typeof j.is_bukti_valid === "boolean" ? j.is_bukti_valid : false;
    const cat =
      typeof j.catatan === "string" && j.catatan.trim()
        ? j.catatan.trim().slice(0, 200)
        : "";
    return {
      nominal_bon: nominalBon,
      is_bukti_valid: isValid,
      catatan: cat,
    };
  } catch (e) {
    console.error("[mira.vision] gagal baca bukti:", e);
    return {
      nominal_bon: null,
      is_bukti_valid: false,
      catatan: "Error saat membaca bukti.",
    };
  }
}
