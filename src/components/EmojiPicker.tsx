"use client";
import { useEffect } from "react";

const EMOJI_GROUPS: { label: string; emojis: string[] }[] = [
  {
    label: "Smiley",
    emojis: ["😀","😁","😂","🤣","😊","😇","🙂","😉","😍","🥰","😘","😜","🤪","😎","🤩","🥳","😏","😒","😔","😢","😭","😤","😠","😡","🤯","😳","🥺","😴","🤤","😬","🙄","😮"],
  },
  {
    label: "Gestur",
    emojis: ["👍","👎","👏","🙌","👌","✌️","🤞","🤝","🙏","💪","👋","🤙","👇","👆","👉","👈","✊","👊","🤛","🤜"],
  },
  {
    label: "Hati & Simbol",
    emojis: ["❤️","🧡","💛","💚","💙","💜","🖤","🤍","💔","💯","✅","❌","⭕","🔥","⭐","🎉","🎊","💥","❓","❗","⚠️","📌"],
  },
  {
    label: "Objek",
    emojis: ["💻","📱","🖥️","⌨️","🖱️","💾","💰","💵","🧾","📦","🛒","🔧","📞","⏰","📎","📷","🎬","📊","✍️","👀"],
  },
];

type Props = {
  onPick: (emoji: string) => void;
  onClose: () => void;
};

export default function EmojiPicker({ onPick, onClose }: Props) {
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

  return (
    <>
      <div className="fixed inset-0 z-30" onClick={onClose} />
      <div className="absolute bottom-full mb-2 left-0 z-40 bg-white rounded-xl shadow-xl border w-72 max-w-[calc(100vw-1.5rem)] max-h-72 overflow-y-auto p-2">
        {EMOJI_GROUPS.map((g) => (
          <div key={g.label} className="mb-2">
            <div className="text-[11px] font-semibold text-slate-400 px-1 mb-1">
              {g.label}
            </div>
            <div className="grid grid-cols-8 gap-0.5">
              {g.emojis.map((e, i) => (
                <button
                  key={`${g.label}-${i}`}
                  type="button"
                  onClick={() => onPick(e)}
                  className="w-8 h-8 flex items-center justify-center text-xl rounded hover:bg-slate-100"
                >
                  {e}
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </>
  );
}