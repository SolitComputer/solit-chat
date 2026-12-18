// Util parsing mention (@all & @user) — dipakai server (insert/notif) & client (render).
//
// Format text di DB: plain text seperti yang user ketik.
// Contoh: "halo @Moreno @all tolong cek ini".
// Parsing pakai longest-match terhadap daftar anggota grup aktual —
// jadi nama ber-spasi ("Moreno Smith") tetap jalan selama picker menginject
// nama lengkap. Untuk @all, token special-case.

export const MENTION_ALL_TOKENS = new Set(["all", "semua", "everyone"]);

export type MentionMember = {
  user_id: string;
  name: string;
};

export type MentionSegment =
  | { kind: "text"; text: string }
  | { kind: "mention-all"; raw: string }
  | { kind: "mention-user"; raw: string; user_id: string; name: string };

// Boundary sebelum "@" harus whitespace / awal string / tanda baca umum,
// supaya "email@domain" tidak ikut ter-parse.
function isMentionBoundary(ch: string | undefined): boolean {
  if (ch === undefined) return true;
  return /[\s\(\[\{.,;:!?'"`\-]/.test(ch);
}

// Cek apakah substring di posisi `at` setelah "@" cocok ke salah satu nama di list.
// Return panjang karakter yang match (termasuk nama), atau 0 kalau tidak cocok.
// Longest-match: nama terpanjang menang kalau ada ambiguity ("Moreno" vs "Moreno Smith").
function matchName(content: string, at: number, names: string[]): string | null {
  const rest = content.slice(at);
  const lowerRest = rest.toLowerCase();
  let best: string | null = null;
  for (const n of names) {
    if (!n) continue;
    const ln = n.toLowerCase();
    if (lowerRest.startsWith(ln)) {
      // Karakter sesudah nama harus boundary juga (biar "@Moreno1" nggak match "Moreno")
      const after = rest.charAt(ln.length);
      if (after === "" || isMentionBoundary(after)) {
        if (!best || n.length > best.length) best = n;
      }
    }
  }
  return best;
}

// Parse content jadi segments untuk rendering.
export function parseMentions(
  content: string,
  members: MentionMember[]
): MentionSegment[] {
  const out: MentionSegment[] = [];
  if (!content) return out;

  const names = members.map((m) => m.name).filter(Boolean);
  // Sort by length desc biar matchName longest-match dapat kandidat besar dulu.
  names.sort((a, b) => b.length - a.length);
  const nameToId = new Map<string, string>();
  members.forEach((m) => {
    if (m.name) nameToId.set(m.name.toLowerCase(), m.user_id);
  });

  let i = 0;
  let buf = "";
  const flush = () => {
    if (buf) {
      out.push({ kind: "text", text: buf });
      buf = "";
    }
  };

  while (i < content.length) {
    const ch = content[i];
    if (ch === "@" && isMentionBoundary(content[i - 1])) {
      // Coba @all / @semua / @everyone
      let matchedToken: string | null = null;
      for (const tok of MENTION_ALL_TOKENS) {
        const slice = content.slice(i + 1, i + 1 + tok.length);
        if (slice.toLowerCase() === tok) {
          const after = content.charAt(i + 1 + tok.length);
          if (after === "" || isMentionBoundary(after)) {
            matchedToken = tok;
            break;
          }
        }
      }
      if (matchedToken) {
        flush();
        out.push({ kind: "mention-all", raw: "@" + matchedToken });
        i += 1 + matchedToken.length;
        continue;
      }
      // Coba match nama anggota
      const matched = matchName(content, i + 1, names);
      if (matched) {
        flush();
        out.push({
          kind: "mention-user",
          raw: "@" + matched,
          user_id: nameToId.get(matched.toLowerCase())!,
          name: matched,
        });
        i += 1 + matched.length;
        continue;
      }
    }
    buf += ch;
    i += 1;
  }
  flush();
  return out;
}

// Ekstrak user_id + flag all dari content — dipakai server saat insert/edit.
export function extractMentions(
  content: string,
  members: MentionMember[]
): { user_ids: string[]; all: boolean } {
  const segs = parseMentions(content, members);
  const set = new Set<string>();
  let all = false;
  for (const s of segs) {
    if (s.kind === "mention-all") all = true;
    else if (s.kind === "mention-user") set.add(s.user_id);
  }
  return { user_ids: Array.from(set), all };
}

// Helper buat composer: inject mention di posisi caret.
// Return teks baru + posisi caret baru. `anchor` = index karakter "@" yg memicu picker,
// `caret` = posisi caret saat picker aktif. Teks antara [anchor+1, caret) adalah query
// yang sudah user ketik; kita ganti dengan nama pilihan.
export function injectMention(
  text: string,
  anchor: number,
  caret: number,
  pickedName: string
): { text: string; caret: number } {
  const before = text.slice(0, anchor); // sampai sebelum "@"
  const after = text.slice(caret);
  const insertion = "@" + pickedName + " ";
  const newText = before + insertion + after;
  return { text: newText, caret: before.length + insertion.length };
}
