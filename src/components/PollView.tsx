"use client";
import { useState } from "react";
import type { Poll } from "@/lib/polls";

type Props = {
  poll: Poll;
  onVoted: (poll: Poll) => void;
  tone?: "in" | "out";
};

export default function PollView({ poll, onVoted, tone = "in" }: Props) {
  const [busy, setBusy] = useState(false);

  async function vote(optionId: string) {
    if (busy) return;
    setBusy(true);
    try {
      const r = await fetch(`/api/polls/${poll.id}/vote`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ option_id: optionId }),
      });
      const d = await r.json();
      if (d.success && d.poll) onVoted(d.poll);
    } finally {
      setBusy(false);
    }
  }

  const total = Math.max(1, poll.total_votes);
  const chipBg = tone === "out" ? "bg-cyan-800/10" : "bg-slate-100";

  return (
    <div className="px-1 pt-1 pb-0.5 min-w-[220px] max-w-[320px]">
      <div className="flex items-center gap-1.5 mb-1.5">
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="#0e7490" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M18 20V10M12 20V4M6 20v-6" />
        </svg>
        <span className="text-[11px] font-semibold text-[#0e7490] uppercase tracking-wide">
          Polling
        </span>
        {poll.allow_multiple && (
          <span className="text-[10px] text-slate-500">(multi)</span>
        )}
      </div>
      <div className="font-medium text-[14px] mb-2">{poll.question}</div>
      <div className="space-y-1.5">
        {poll.options.map((o) => {
          const pct = Math.round((o.votes / total) * 100);
          const mine = poll.my_votes.includes(o.id);
          return (
            <button
              key={o.id}
              type="button"
              disabled={busy}
              onClick={() => vote(o.id)}
              className={`w-full relative overflow-hidden rounded-lg px-3 py-2 text-left text-[13px] border transition ${
                mine ? "border-[#0e7490] bg-cyan-50" : `border-slate-200 ${chipBg} hover:bg-slate-200/70`
              } disabled:opacity-60`}
            >
              <div
                className="absolute inset-y-0 left-0 bg-[#0e7490]/15"
                style={{ width: `${pct}%` }}
              />
              <div className="relative flex items-center justify-between gap-2">
                <span className="flex items-center gap-2 min-w-0">
                  {mine && (
                    <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="#0e7490" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                      <polyline points="20 6 9 17 4 12" />
                    </svg>
                  )}
                  <span className="truncate">{o.text}</span>
                </span>
                <span className="text-[11px] text-slate-600 shrink-0">
                  {o.votes} · {pct}%
                </span>
              </div>
            </button>
          );
        })}
      </div>
      <div className="text-[11px] text-slate-500 mt-2">
        {poll.total_votes} suara
      </div>
    </div>
  );
}
