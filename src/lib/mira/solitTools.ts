// Penghubung ke solit-tools (layanan OCR internal). SERVER-ONLY.
export type OcrResult = {
  text: string;
  confidence: number;
  low_confidence_lines: string[];
  pages_read: number;
  pages_total: number;
};

export async function ocrFile(buf: Buffer, name: string): Promise<OcrResult | null> {
  const url = process.env.SOLIT_TOOLS_URL;
  const key = process.env.SOLIT_TOOLS_KEY;
  if (!url || !key) return null;
  try {
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(buf)]), name);
    const res = await fetch(`${url}/ocr`, {
      method: "POST",
      headers: { "x-api-key": key },
      body: form,
      signal: AbortSignal.timeout(60_000),
    });
    if (!res.ok) {
      console.error("[solit-tools] OCR gagal:", res.status);
      return null;
    }
    return (await res.json()) as OcrResult;
  } catch (e) {
    console.error("[solit-tools] tidak bisa dihubungi:", e);
    return null;
  }
}