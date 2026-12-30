// Daftar sumber internet di bawah balasan Mira. Datanya dari metadata.sumber_internet
// (diisi KODE dari kutipan asli, bukan ditulis otak). Hanya link http/https yang tampil.
type Sumber = { judul: string; url: string; situs: string };

function rapikan(raw: unknown): Sumber[] {
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((s): Sumber[] => {
    const url = String(s?.url ?? "");
    if (!/^https?:\/\//i.test(url)) return [];
    try {
      const situs = new URL(url).hostname.replace(/^www\./, "");
      return [{ url, situs, judul: String(s?.judul ?? "") || situs }];
    } catch {
      return [];
    }
  });
}

export default function MiraSumber({ raw }: { raw: unknown }) {
  const sumber = rapikan(raw);
  if (sumber.length === 0) return null;
  return (
    <div className="mt-2 border-t border-black/10 pt-1.5 text-[12.5px]">
      <div className="font-semibold text-slate-600">Sumber internet</div>
      <ul>
        {sumber.map((s) => (
          <li key={s.url} className="mt-0.5">
            <a
              href={s.url}
              target="_blank"
              rel="noopener noreferrer nofollow"
              className="break-words text-[color:var(--brand-700)] underline underline-offset-2"
            >
              {s.judul}
            </a>
            <span className="text-slate-500"> · {s.situs}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}