// Render isi pesan asisten AI (dipakai Mira & Alya).
// Dipindah apa adanya dari MiraRoom.tsx.
import type React from "react";

// Render inline (dipakai di baris biasa, list, label & sel tabel):
// **bold**, `code`, dan _miring_.
function renderInline(text: string, keyBase: string): React.ReactNode[] {
  const parts: React.ReactNode[] = [];
  const regex = /(\*\*[^*]+\*\*|`[^`]+`|_[^_\s][^_]*_)/g;
  let match: RegExpExecArray | null;
  let lastEnd = 0;
  let key = 0;
  while ((match = regex.exec(text)) !== null) {
    const tok = match[0];
    const start = match.index;
    if (tok.startsWith("_")) {
      // _miring_ cuma kalau berdiri sendiri — bukan bagian kata / snake_case.
      const before = start > 0 ? text[start - 1] : " ";
      const after = start + tok.length < text.length ? text[start + tok.length] : " ";
      if (!/[\s(]/.test(before) || !/[\s.,;:!?)]/.test(after) || /\s_$/.test(tok)) {
        regex.lastIndex = start + 1;
        continue;
      }
    }
    if (start > lastEnd) parts.push(text.slice(lastEnd, start));
    if (tok.startsWith("**")) {
      parts.push(<strong key={`${keyBase}-b-${key++}`}>{tok.slice(2, -2)}</strong>);
    } else if (tok.startsWith("`")) {
      parts.push(
        <code
          key={`${keyBase}-c-${key++}`}
          className="px-1.5 py-0.5 rounded bg-black/10 text-[12.5px] font-mono break-all"
        >
          {tok.slice(1, -1)}
        </code>
      );
    } else {
      parts.push(<em key={`${keyBase}-i-${key++}`}>{tok.slice(1, -1)}</em>);
    }
    lastEnd = start + tok.length;
  }
  if (lastEnd < text.length) parts.push(text.slice(lastEnd));
  return parts.length ? parts : [text];
}

// Cek apakah sebuah baris adalah GARIS PEMISAH tabel Markdown (|---|---|).
function isTableSeparator(line: string): boolean {
  const t = line.trim();
  if (!t.includes("-") || !t.includes("|")) return false;
  const cells = t.replace(/^\|/, "").replace(/\|$/, "").split("|");
  return cells.length > 0 && cells.every((c) => /^\s*:?-+:?\s*$/.test(c));
}

// Pecah 1 baris tabel jadi sel-sel (buang pipe tepi kiri/kanan).
function splitTableRow(line: string): string[] {
  return line.trim().replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}

// Satu "blok" isi pesan Mira: paragraf, judul, list, label: nilai, atau tabel.
type MiraBlock =
  | { t: "p"; lines: string[]; tight?: boolean }
  | { t: "h"; text: string; tight?: boolean }
  | { t: "ul"; items: string[]; tight?: boolean }
  | { t: "ol"; items: { n: string; text: string }[]; tight?: boolean }
  | { t: "kv"; rows: { k: string; v: string }[]; tight?: boolean }
  | { t: "table"; header: string[]; rows: string[][]; tight?: boolean };

const RE_HEADING = /^#{1,4}\s+(.+)$/;
const RE_BULLET = /^[-•*]\s+(.+)$/;
const RE_NUMBERED = /^(\d{1,2})[.)]\s+(.+)$/;
// "Label: nilai" — label pendek 1–2 kata (huruf saja), diawali huruf kapital.
// Contoh cocok: "Pemohon:", "Analisa Mira:", "Disetujui oleh:". Kalimat biasa
// yang kebetulan ada titik dua (3+ kata / ada angka / koma) TIDAK kena.
const RE_LABEL = /^([A-Z][A-Za-z]*(?:\s[A-Za-z]+)?)\s*:\s*(.*)$/;

// Pecah teks jadi blok-blok. Baris kosong = paragraf baru.
function parseBlocks(content: string): MiraBlock[] {
  const lines = content.replace(/\r\n/g, "\n").split("\n");
  const blocks: MiraBlock[] = [];
  // fresh = baris berikutnya wajib mulai blok baru (awal teks / habis baris kosong).
  const st = { fresh: true };
  const push = (b: MiraBlock) => {
    const prev = blocks[blocks.length - 1];
    // Blok yang langsung nempel di bawah judul (tanpa baris kosong) → jaraknya rapat.
    if (!st.fresh && prev && prev.t === "h") b.tight = true;
    blocks.push(b);
    st.fresh = false;
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const tl = line.trim();
    if (tl === "") {
      st.fresh = true;
      continue;
    }
    // Tabel Markdown: baris ber-"|" + baris berikutnya garis pemisah.
    if (line.includes("|") && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      const header = splitTableRow(line);
      const rows: string[][] = [];
      let j = i + 2;
      while (j < lines.length && lines[j].trim() !== "" && lines[j].includes("|")) {
        rows.push(splitTableRow(lines[j]));
        j++;
      }
      push({ t: "table", header, rows });
      st.fresh = true;
      i = j - 1;
      continue;
    }
    const last = st.fresh ? undefined : blocks[blocks.length - 1];

    const mH = tl.match(RE_HEADING);
    if (mH) {
      push({ t: "h", text: mH[1].trim() });
      continue;
    }
    const mB = tl.match(RE_BULLET);
    if (mB) {
      if (last && last.t === "ul") last.items.push(mB[1].trim());
      else push({ t: "ul", items: [mB[1].trim()] });
      continue;
    }
    const mN = tl.match(RE_NUMBERED);
    if (mN) {
      if (last && last.t === "ol") last.items.push({ n: mN[1], text: mN[2].trim() });
      else push({ t: "ol", items: [{ n: mN[1], text: mN[2].trim() }] });
      continue;
    }
    // Baris menjorok tepat di bawah item list = lanjutan item itu.
    if (last && (last.t === "ul" || last.t === "ol") && /^\s{2,}\S/.test(line)) {
      if (last.t === "ul") last.items[last.items.length - 1] += " " + tl;
      else last.items[last.items.length - 1].text += " " + tl;
      continue;
    }
    const mL = tl.length <= 200 && !/https?:\/\//i.test(tl) ? tl.match(RE_LABEL) : null;
    if (mL) {
      const k = mL[1].trim();
      const v = mL[2].trim();
      if (!v) {
        // "Analisa Mira:" tanpa isi = judul bagian.
        push({ t: "h", text: k });
      } else if (last && last.t === "kv") {
        last.rows.push({ k, v });
      } else {
        push({ t: "kv", rows: [{ k, v }] });
      }
      continue;
    }
    if (last && last.t === "p") last.lines.push(tl);
    else push({ t: "p", lines: [tl] });
  }
  return blocks;
}

// Render isi pesan Mira jadi blok rapi: paragraf berjarak, judul tebal,
// bullet/nomor menjorok, "Label: nilai" sejajar, tabel Markdown jadi <table>.
export function renderContent(content: string): React.ReactNode[] {
  return parseBlocks(content).map((b, bi) => {
    const key = `blk-${bi}`;
    // Jarak antar blok: normal mt-2.5, rapat mt-1 kalau nempel di bawah judul.
    const mt = bi === 0 ? "" : b.tight ? "mt-1" : "mt-2.5";
    switch (b.t) {
      case "h":
        return (
          <div key={key} className={`font-semibold ${mt}`}>
            {renderInline(b.text, key)}
          </div>
        );
      case "p":
        return (
          <p key={key} className={mt}>
            {b.lines.map((ln, li) => (
              <span key={li}>
                {renderInline(ln, `${key}-${li}`)}
                {li < b.lines.length - 1 && <br />}
              </span>
            ))}
          </p>
        );
      case "ul":
        return (
          <ul key={key} className={mt}>
            {b.items.map((it, ii) => (
              <li key={ii} className={`flex gap-2 ${ii > 0 ? "mt-1" : ""}`}>
                <span aria-hidden className="mt-[0.6em] h-[5px] w-[5px] shrink-0 rounded-full bg-current opacity-60" />
                <span className="min-w-0 flex-1">{renderInline(it, `${key}-${ii}`)}</span>
              </li>
            ))}
          </ul>
        );
      case "ol":
        return (
          <ol key={key} className={mt}>
            {b.items.map((it, ii) => (
              <li key={ii} className={`flex gap-2 ${ii > 0 ? "mt-1" : ""}`}>
                <span className="shrink-0 min-w-[1.1rem] tabular-nums opacity-70">{it.n}.</span>
                <span className="min-w-0 flex-1">{renderInline(it.text, `${key}-${ii}`)}</span>
              </li>
            ))}
          </ol>
        );
      case "kv":
        return (
          <div key={key} className={`grid grid-cols-[auto_minmax(0,1fr)] gap-x-3 gap-y-1 ${mt}`}>
            {b.rows.map((r, ri) => (
              <div key={ri} className="contents">
                <span className="font-semibold opacity-75 whitespace-nowrap">{r.k}</span>
                <span className="min-w-0">{renderInline(r.v, `${key}-${ri}`)}</span>
              </div>
            ))}
          </div>
        );
      case "table":
        return (
          <div key={key} className={`overflow-x-auto ${mt}`}>
            <table className="w-full text-[13px] border-collapse">
              <thead>
                <tr>
                  {b.header.map((h, hi) => (
                    <th
                      key={hi}
                      className="border border-black/15 bg-black/[0.04] px-2 py-1 text-left font-semibold whitespace-normal"
                    >
                      {renderInline(h, `${key}-th-${hi}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {b.rows.map((r, ri) => (
                  <tr key={ri}>
                    {r.map((c, ci) => (
                      <td key={ci} className="border border-black/15 px-2 py-1 align-top whitespace-normal">
                        {renderInline(c, `${key}-td-${ri}-${ci}`)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      default:
        return null;
    }
  });
}
