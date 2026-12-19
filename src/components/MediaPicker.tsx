"use client";
import { useEffect, useRef, useState } from "react";

export type GifItem = {
  id: string;
  title: string;
  url: string;
  preview: string;
  width: number;
  height: number;
};

const EMOJI_GROUPS: { label: string; icon: string; emojis: string[] }[] = [
  {
    label: "Smiley & Emosi",
    icon: "😀",
    emojis: ["😀","😃","😄","😁","😆","😅","🤣","😂","🙂","🙃","🫠","😉","😊","😇","🥰","😍","🤩","😘","😗","☺️","😚","😙","🥲","😋","😛","😜","🤪","😝","🤑","🤗","🤭","🫢","🫣","🤫","🤔","🫡","🤐","🤨","😐","😑","😶","🫥","😏","😒","🙄","😬","🤥","😌","😔","😪","🤤","😴","😷","🤒","🤕","🤢","🤮","🤧","🥵","🥶","🥴","😵","😵‍💫","🤯","🤠","🥳","🥸","😎","🤓","🧐","😕","🫤","😟","🙁","☹️","😮","😯","😲","😳","🥺","🥹","😦","😧","😨","😰","😥","😢","😭","😱","😖","😣","😞","😓","😩","😫","🥱","😤","😡","😠","🤬","😈","👿","💀","☠️","💩","🤡","👹","👺","👻","👽","👾","🤖","😺","😸","😹","😻","😼","😽","🙀","😿","😾"],
  },
  {
    label: "Orang & Gestur",
    icon: "👋",
    emojis: ["👋","🤚","🖐","✋","🖖","👌","🤌","🤏","✌️","🤞","🫰","🤟","🤘","🤙","🫲","🫱","🫳","🫴","👈","👉","👆","🖕","👇","☝️","🫵","👍","👎","✊","👊","🤛","🤜","👏","🙌","🫶","👐","🤲","🤝","🙏","✍️","💅","🤳","💪","🦾","🦵","🦿","🦶","👣","👂","🦻","👃","🧠","🫀","🫁","🦷","🦴","👀","👁","👅","👄","🫦","💋","👶","🧒","👦","👧","🧑","👱","👨","🧔","👩","🧓","👴","👵","🙍","🙎","🙅","🙆","💁","🙋","🧏","🙇","🤦","🤷","👮","🕵️","💂","🥷","👷","🫅","🤴","👸","👳","👲","🧕","🤵","👰","🤰","🫄","🤱","👼","🎅","🤶","🦸","🦹","🧙","🧚","🧛","🧜","🧝","🧞","🧟","💆","💇","🚶","🧍","🧎","🏃","💃","🕺","👯","🧖","🧗","👫","👬","👭","🧑‍🤝‍🧑"],
  },
  {
    label: "Hewan & Alam",
    icon: "🐻",
    emojis: ["🐶","🐱","🐭","🐹","🐰","🦊","🐻","🐼","🐻‍❄️","🐨","🐯","🦁","🐮","🐷","🐽","🐸","🐵","🙈","🙉","🙊","🐒","🐔","🐧","🐦","🐤","🐣","🐥","🦆","🦅","🦉","🦇","🐺","🐗","🐴","🦄","🐝","🪱","🐛","🦋","🐌","🐞","🐜","🪰","🪲","🪳","🦟","🦗","🕷","🕸","🦂","🐢","🐍","🦎","🦖","🦕","🐙","🦑","🦐","🦞","🦀","🐡","🐠","🐟","🐬","🐳","🐋","🦈","🐊","🐅","🐆","🦓","🦍","🦧","🦣","🐘","🦛","🦏","🐪","🐫","🦒","🦘","🦬","🐃","🐂","🐄","🐎","🐖","🐏","🐑","🦙","🐐","🦌","🐕","🐩","🦮","🐈","🐓","🦃","🦚","🦜","🦢","🦩","🕊","🐇","🦝","🦨","🦡","🦫","🦦","🦥","🐁","🐀","🐿","🦔","🐾","🐉","🐲","🌵","🎄","🌲","🌳","🌴","🪵","🌱","🌿","☘️","🍀","🎍","🪴","🎋","🍃","🍂","🍁","🍄","🐚","🪨","🌾","💐","🌷","🌹","🥀","🌺","🌸","🌼","🌻","🌞","🌝","🌛","🌜","🌚","🌕","🌖","🌗","🌘","🌑","🌒","🌓","🌔","🌙","🌎","🌍","🌏","🪐","💫","⭐","🌟","✨","⚡","☄️","💥","🔥","🌪","🌈","☀️","🌤","⛅","🌥","☁️","🌦","🌧","⛈","🌩","🌨","❄️","☃️","⛄","🌬","💨","💧","💦","☔","☂️","🌊"],
  },
  {
    label: "Makanan & Minuman",
    icon: "🍔",
    emojis: ["🍏","🍎","🍐","🍊","🍋","🍌","🍉","🍇","🍓","🫐","🍈","🍒","🍑","🥭","🍍","🥥","🥝","🍅","🍆","🥑","🥦","🥬","🥒","🌶","🫑","🌽","🥕","🫒","🧄","🧅","🥔","🍠","🥐","🥯","🍞","🥖","🥨","🧀","🥚","🍳","🧈","🥞","🧇","🥓","🥩","🍗","🍖","🦴","🌭","🍔","🍟","🍕","🫓","🥪","🥙","🧆","🌮","🌯","🫔","🥗","🥘","🫕","🥫","🍝","🍜","🍲","🍛","🍣","🍱","🥟","🦪","🍤","🍙","🍚","🍘","🍥","🥠","🥮","🍢","🍡","🍧","🍨","🍦","🥧","🧁","🍰","🎂","🍮","🍭","🍬","🍫","🍿","🍩","🍪","🌰","🥜","🍯","🥛","🍼","🫖","☕","🍵","🧃","🥤","🧋","🍶","🍺","🍻","🥂","🍷","🥃","🍸","🍹","🧉","🍾","🧊","🥄","🍴","🍽","🥣","🥡","🥢"],
  },
  {
    label: "Aktivitas",
    icon: "⚽",
    emojis: ["⚽","🏀","🏈","⚾","🥎","🎾","🏐","🏉","🥏","🎱","🪀","🏓","🏸","🏒","🏑","🥍","🏏","🪃","🥅","⛳","🪁","🏹","🎣","🤿","🥊","🥋","🎽","🛹","🛼","🛷","⛸","🥌","🎿","⛷","🏂","🪂","🏋️","🤼","🤸","⛹️","🤺","🤾","🏌️","🏇","🧘","🏄","🏊","🤽","🚣","🧗","🚵","🚴","🏆","🥇","🥈","🥉","🏅","🎖","🏵","🎗","🎫","🎟","🎪","🤹","🎭","🩰","🎨","🎬","🎤","🎧","🎼","🎹","🥁","🪘","🎷","🎺","🪗","🎸","🪕","🎻","🎲","♟","🎯","🎳","🎮","🎰","🧩"],
  },
  {
    label: "Perjalanan & Tempat",
    icon: "🚗",
    emojis: ["🚗","🚕","🚙","🚌","🚎","🏎","🚓","🚑","🚒","🚐","🛻","🚚","🚛","🚜","🦯","🦽","🦼","🛴","🚲","🛵","🏍","🛺","🚨","🚔","🚍","🚘","🚖","🚡","🚠","🚟","🚃","🚋","🚞","🚝","🚄","🚅","🚈","🚂","🚆","🚇","🚊","🚉","✈️","🛫","🛬","🛩","💺","🚁","🛰","🚀","🛸","🚢","⛴","🛥","🚤","⛵","🛶","⚓","⛽","🚧","🚦","🚥","🗺","🗿","🗽","🗼","🏰","🏯","🏟","🎡","🎢","🎠","⛲","⛱","🏖","🏝","🏜","🌋","⛰","🏔","🗻","🏕","⛺","🛖","🏠","🏡","🏘","🏚","🏗","🏭","🏢","🏬","🏣","🏤","🏥","🏦","🏨","🏪","🏫","🏩","💒","🏛","⛪","🕌","🕍","🛕","🕋","⛩","🏙","🌁","🌃","🌄","🌅","🌇","🌆","🏞","🎑","🌉"],
  },
  {
    label: "Objek",
    icon: "💡",
    emojis: ["⌚","📱","📲","💻","⌨️","🖥","🖨","🖱","🖲","🕹","🗜","💽","💾","💿","📀","📼","📷","📸","📹","🎥","📽","🎞","📞","☎️","📟","📠","📺","📻","🎙","🎚","🎛","🧭","⏱","⏲","⏰","🕰","⌛","⏳","📡","🔋","🔌","💡","🔦","🕯","🪔","🧯","🛢","💸","💵","💴","💶","💷","🪙","💰","💳","🧾","💎","⚖️","🪜","🧰","🪛","🔧","🔨","⚒","🛠","⛏","🪚","🔩","⚙️","🧱","⛓","🧲","🔫","💣","🧨","🪓","🔪","🗡","⚔️","🛡","🚬","⚰️","⚱️","🏺","🔮","📿","🧿","💈","⚗️","🔭","🔬","🕳","🩹","🩺","💊","💉","🩸","🧬","🦠","🧫","🧪","🌡","🧹","🧺","🧻","🚽","🚰","🚿","🛁","🛀","🧼","🪥","🪒","🧽","🪣","🧴","🛎","🔑","🗝","🚪","🪑","🛋","🛏","🛌","🧸","🖼","🛍","🛒","🎁","🎈","🎏","🎀","🪄","🎊","🎉","🎎","🏮","🎐","🧧","✉️","📩","📨","📧","💌","📦","🏷","📪","📫","📬","📭","📮","📜","📃","📄","📑","📊","📈","📉","🗒","🗓","📆","📅","🗑","📇","🗃","🗳","🗄","📋","📁","📂","🗞","📰","📓","📔","📒","📕","📗","📘","📙","📚","📖","🔖","🔗","📎","🖇","📐","📏","🧮","📌","📍","✂️","🖊","🖋","✒️","🖌","🖍","📝","✏️","🔍","🔎","🔏","🔐","🔒","🔓"],
  },
  {
    label: "Simbol",
    icon: "❤️",
    emojis: ["❤️","🧡","💛","💚","💙","💜","🖤","🤍","🤎","💔","❣️","💕","💞","💓","💗","💖","💘","💝","💟","☮️","✝️","☪️","🕉","☸️","✡️","🔯","🕎","☯️","☦️","🛐","⛎","♈","♉","♊","♋","♌","♍","♎","♏","♐","♑","♒","♓","🆔","⚛️","🉑","☢️","☣️","📴","📳","🈶","🈚","🈸","🈺","🈷️","✴️","🆚","💮","🉐","㊙️","㊗️","🈴","🈵","🈹","🈲","🅰️","🅱️","🆎","🆑","🅾️","🆘","❌","⭕","🛑","⛔","📛","🚫","💯","💢","♨️","🚷","🚯","🚳","🚱","🔞","📵","🚭","❗","❕","❓","❔","‼️","⁉️","🔅","🔆","〽️","⚠️","🚸","🔱","⚜️","🔰","♻️","✅","🈯","💹","❇️","✳️","❎","🌐","💠","Ⓜ️","🌀","💤","🏧","🚾","♿","🅿️","🛗","🈳","🈂️","🛂","🛃","🛄","🛅","🚹","🚺","🚼","🚻","🚮","🎦","📶","🔣","ℹ️","🔤","🔡","🔠","🆖","🆗","🆙","🆒","🆕","🆓","0️⃣","1️⃣","2️⃣","3️⃣","4️⃣","5️⃣","6️⃣","7️⃣","8️⃣","9️⃣","🔟","🔢","#️⃣","*️⃣","⏏️","▶️","⏸","⏯","⏹","⏺","⏭","⏮","⏩","⏪","⏫","⏬","◀️","🔼","🔽","➡️","⬅️","⬆️","⬇️","↗️","↘️","↙️","↖️","↕️","↔️","↪️","↩️","⤴️","⤵️","🔀","🔁","🔂","🔄","🔃","🎵","🎶","➕","➖","➗","✖️","🟰","♾️","💲","💱","™️","©️","®️","〰️","➰","➿","🔚","🔙","🔛","🔝","🔜","✔️","☑️","🔘","🔴","🟠","🟡","🟢","🔵","🟣","⚫","⚪","🟤","🔺","🔻","🔸","🔹","🔶","🔷","🔳","🔲","▪️","▫️","◾","◽","◼️","◻️","🟥","🟧","🟨","🟩","🟦","🟪","⬛","⬜","🟫","🔈","🔇","🔉","🔊","🔔","🔕","📣","📢","💬","💭","🗯","♠️","♣️","♥️","♦️","🃏","🎴","🀄","🕐","🕑","🕒","🕓","🕔","🕕","🕖","🕗","🕘","🕙","🕚","🕛"],
  },
  {
    label: "Bendera",
    icon: "🏁",
    emojis: ["🏁","🚩","🎌","🏴","🏳️","🏳️‍🌈","🏳️‍⚧️","🏴‍☠️","🇮🇩","🇸🇦","🇺🇸","🇯🇵","🇬🇧","🇰🇷","🇨🇳","🇸🇬","🇲🇾","🇦🇺","🇩🇪","🇫🇷","🇮🇹","🇪🇸","🇳🇱","🇧🇷","🇮🇳","🇷🇺","🇹🇭","🇵🇭","🇻🇳","🇦🇪","🇹🇷","🇨🇦"],
  },
];

type Props = {
  onPickEmoji: (emoji: string) => void;
  onPickGif: (gif: GifItem) => void;
  onClose: () => void;
  initialTab?: "emoji" | "gif";
};

export default function MediaPicker({ onPickEmoji, onPickGif, onClose, initialTab = "emoji" }: Props) {
  const [tab, setTab] = useState<"emoji" | "gif">(initialTab);

  // Ref tiap grup emoji → buat lompat lewat baris kategori di atas
  const groupRefs = useRef<Record<string, HTMLDivElement | null>>({});
  function jumpTo(label: string) {
    groupRefs.current[label]?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  // ===== GIF state =====
  const [q, setQ] = useState("");
  const [gifs, setGifs] = useState<GifItem[]>([]);
  const [gifLoading, setGifLoading] = useState(false);
  const [gifErr, setGifErr] = useState<string | null>(null);
  const gifLoadedRef = useRef(false); // load pertama instan, selanjutnya di-debounce
  const debRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  async function runGif(query: string) {
    setGifLoading(true);
    setGifErr(null);
    try {
      const r = await fetch(`/api/gif${query ? `?q=${encodeURIComponent(query)}` : ""}`);
      const d = await r.json();
      if (!d.success) {
        setGifErr(d.message || "Gagal memuat GIF");
        setGifs([]);
      } else {
        setGifs(d.gifs);
      }
    } catch {
      setGifErr("Gagal memuat GIF");
    } finally {
      setGifLoading(false);
      gifLoadedRef.current = true;
    }
  }

  // Load GIF cuma pas tab GIF kebuka (lazy) + debounce tiap ketik
  useEffect(() => {
    if (tab !== "gif") return;
    if (debRef.current) clearTimeout(debRef.current);
    debRef.current = setTimeout(() => runGif(q.trim()), gifLoadedRef.current ? 350 : 0);
    return () => {
      if (debRef.current) clearTimeout(debRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tab, q]);

  return (
    <>
      {/* Backdrop — tap di luar buat nutup */}
      <div className="fixed inset-0 z-30" onClick={onClose} />

      {/* Panel tunggal ala WA — ukuran sama buat Emoji & GIF (nggak loncat) */}
      <div
        className="absolute bottom-full left-2 right-2 mb-2 z-40 bg-white rounded-2xl shadow-2xl border border-[color:var(--border-default)] flex flex-col overflow-hidden max-w-[calc(100vw-1rem)]"
        style={{ height: "min(22rem, 60vh)" }}
      >
        {/* ===== Konten ===== */}
        <div className="flex-1 min-h-0 flex flex-col">
          {tab === "emoji" ? (
            <>
              {/* Baris kategori (lompat antar grup) */}
              <div className="shrink-0 flex items-center gap-0.5 px-1.5 py-1 border-b border-slate-100 overflow-x-auto [&::-webkit-scrollbar]:hidden">
                {EMOJI_GROUPS.map((g) => (
                  <button
                    key={g.label}
                    type="button"
                    onClick={() => jumpTo(g.label)}
                    className="shrink-0 w-8 h-8 flex items-center justify-center text-lg rounded-lg hover:bg-slate-100 active:scale-95 transition"
                    title={g.label}
                    aria-label={g.label}
                  >
                    {g.icon}
                  </button>
                ))}
              </div>
              {/* Grid emoji (scroll) */}
              <div className="flex-1 overflow-y-auto overscroll-contain p-2 [-webkit-overflow-scrolling:touch]">
                {EMOJI_GROUPS.map((g) => (
                  <div
                    key={g.label}
                    ref={(el) => {
                      groupRefs.current[g.label] = el;
                    }}
                    className="mb-3 scroll-mt-2"
                  >
                    <div className="text-[11px] font-semibold text-slate-400 px-1 mb-1.5">
                      {g.label}
                    </div>
                    <div className="grid grid-cols-8 gap-0.5">
                      {g.emojis.map((e, i) => (
                        <button
                          key={`${g.label}-${i}`}
                          type="button"
                          onClick={() => onPickEmoji(e)}
                          className="aspect-square w-full flex items-center justify-center text-xl rounded hover:bg-slate-100"
                        >
                          {e}
                        </button>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </>
          ) : (
            <>
              <div className="p-2 border-b border-slate-100 shrink-0">
                <input
                  autoFocus
                  value={q}
                  onChange={(e) => setQ(e.target.value)}
                  placeholder="Cari GIF..."
                  className="w-full bg-slate-100 rounded-lg px-3 py-2 text-sm outline-none focus:ring-1 focus:ring-[#0e7490]/30"
                />
              </div>
              <div className="flex-1 overflow-y-auto p-2">
                {gifLoading && (
                  <div className="p-6 text-sm text-slate-500 text-center">Memuat GIF...</div>
                )}
                {gifErr && (
                  <div className="m-2 text-sm text-red-600 bg-red-50 rounded px-3 py-2">{gifErr}</div>
                )}
                {!gifLoading && gifs.length === 0 && !gifErr && (
                  <div className="p-6 text-sm text-slate-500 text-center">Tidak ada hasil</div>
                )}
                <div className="grid grid-cols-3 sm:grid-cols-4 gap-2">
                  {gifs.map((g) => (
                    <button
                      key={g.id}
                      type="button"
                      onClick={() => onPickGif(g)}
                      className="aspect-square rounded-lg overflow-hidden bg-slate-100 hover:ring-2 hover:ring-[#0e7490] transition"
                      title={g.title}
                    >
                      <img
                        src={g.preview}
                        alt={g.title}
                        className="w-full h-full object-cover"
                        loading="lazy"
                      />
                    </button>
                  ))}
                </div>
                {!gifLoading && gifs.length > 0 && (
                  <div className="pt-2 text-[10px] text-slate-400 text-right">Powered by GIPHY</div>
                )}
              </div>
            </>
          )}
        </div>

        {/* ===== Toggle bawah (ala WA): Emoji | GIF ===== */}
        <div className="shrink-0 border-t border-slate-100 bg-white flex items-center justify-center gap-1 p-1.5">
          <button
            type="button"
            onClick={() => setTab("emoji")}
            className={`flex items-center gap-1.5 px-5 py-1.5 rounded-full text-sm font-medium transition ${
              tab === "emoji"
                ? "bg-[color:var(--brand-50)] text-[color:var(--brand-700)]"
                : "text-slate-500 hover:bg-slate-100"
            }`}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
              <circle cx="12" cy="12" r="10" />
              <path d="M8 14s1.5 2 4 2 4-2 4-2" />
              <line x1="9" y1="9" x2="9.01" y2="9" />
              <line x1="15" y1="9" x2="15.01" y2="9" />
            </svg>
            Emoji
          </button>
          <button
            type="button"
            onClick={() => setTab("gif")}
            className={`px-6 py-1.5 rounded-full text-sm font-bold transition ${
              tab === "gif"
                ? "bg-[color:var(--brand-50)] text-[color:var(--brand-700)]"
                : "text-slate-500 hover:bg-slate-100"
            }`}
          >
            GIF
          </button>
        </div>
      </div>
    </>
  );
}