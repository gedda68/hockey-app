"use client";

import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import type { AccuracyStats, SuggestionRow } from "@/lib/competitions/matchSuggestions";
import { QUICK_LABEL, type QuickKind } from "@/lib/scoring/scorerRules";

/** What the AI thinks just happened, waiting for the scorer to confirm or reject. Nothing counts until confirmed. */
export default function SuggestionStrip({
  base,
  teamName,
  playerName,
  fallback,
  onChanged,
}: {
  base: string;
  teamName: (id: string) => string;
  playerName: (id: string) => string;
  /** Used when the AI did not say when it happened: the match clock right now. */
  fallback: () => { minute: number | null; period: number };
  onChanged: () => void;
}) {
  const [items, setItems] = useState<SuggestionRow[]>([]);
  const [acc, setAcc] = useState<AccuracyStats | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(() => {
    fetch(`${base}/suggestions`, { credentials: "include", cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (j) { setItems(j.suggestions ?? []); setAcc(j.accuracy ?? null); } })
      .catch(() => undefined);
  }, [base]);
  useEffect(() => {
    load();
    const t = setInterval(load, 6000);
    return () => clearInterval(t);
  }, [load]);

  const decide = async (s: SuggestionRow, action: "confirm" | "reject") => {
    setBusy(s.suggestionId);
    const fb = fallback();
    const edits = action === "confirm" && (s.minute == null || s.period == null) ? { minute: s.minute ?? fb.minute, period: s.period ?? fb.period } : undefined;
    const res = await fetch(`${base}/suggestions`, {
      method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ suggestionId: s.suggestionId, action, ...(edits ? { edits } : {}) }),
    }).catch(() => null);
    setBusy(null);
    if (!res || !res.ok) { const j = await res?.json().catch(() => ({})); toast.error(j?.error || "Couldn't save that. Try again."); return; }
    setItems((cur) => cur.filter((x) => x.suggestionId !== s.suggestionId));
    onChanged();
  };

  if (items.length === 0) return null;
  return (
    <section aria-label="Suggestions to check" className="rounded-3xl border-2 border-violet-300 bg-violet-50 p-3">
      <p className="text-xs font-black uppercase tracking-widest text-violet-800">
        Suggested · check before it counts{acc?.accuracyPct != null ? ` · right ${acc.accuracyPct}% so far` : ""}
      </p>
      <ul className="mt-2 space-y-2">
        {items.map((s) => (
          <li key={s.suggestionId} className="rounded-2xl bg-white p-3 shadow-sm">
            <p className="text-sm font-black">
              {QUICK_LABEL[s.kind as QuickKind] ?? s.kind.replace(/_/g, " ")} · {teamName(s.teamId)}
              {s.memberId ? ` · ${playerName(s.memberId)}` : ""}
              {s.assistMemberId ? ` (assist ${playerName(s.assistMemberId)})` : ""}
            </p>
            <p className="text-xs text-slate-600">
              {s.minute != null ? `${s.minute}' · ` : ""}{Math.round(s.confidence * 100)}% sure
              {s.clipUrl ? <> · <a href={s.clipUrl} target="_blank" rel="noopener noreferrer" className="font-bold text-violet-700 underline">Watch clip</a></> : null}
            </p>
            <div className="mt-2 flex gap-2">
              <button type="button" disabled={busy === s.suggestionId} onClick={() => decide(s, "confirm")} className="min-h-11 flex-1 rounded-xl bg-emerald-600 px-3 text-sm font-black text-white disabled:opacity-50">Confirm</button>
              <button type="button" disabled={busy === s.suggestionId} onClick={() => decide(s, "reject")} className="min-h-11 flex-1 rounded-xl bg-slate-200 px-3 text-sm font-black text-slate-800 disabled:opacity-50">Not right</button>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
