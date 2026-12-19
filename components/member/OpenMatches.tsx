// Matches that still need officials: put your hand up and the coordinator is told. Shows why a match isn't open to you.
"use client";

import { askConfirm } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Hand, MapPin } from "lucide-react";

interface Open { fixtureId: string; scheduledStart: string | null; venueName: string | null; round?: number; open: number; reserveNeeded?: boolean; canDo: boolean; reasons: string[]; interested: boolean }

const when = (iso?: string | null) =>
  iso ? new Date(iso).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "Time to be confirmed";

export default function OpenMatches() {
  const [rows, setRows] = useState<Open[] | null>(null);
  const [busy, setBusy] = useState<string | null>(null);

  const load = useCallback(async () => {
    const r = await fetch("/api/member/open-matches", { credentials: "include" }).catch(() => null);
    setRows(r?.ok ? (await r.json()).matches ?? [] : []);
  }, []);
  useEffect(() => { void load(); }, [load]);

  const toggle = async (m: Open) => {
    if (m.interested && !(await askConfirm("Withdraw your offer to do this match?"))) return;
    setBusy(m.fixtureId);
    try {
      const r = m.interested
        ? await fetch(`/api/member/open-matches?fixtureId=${encodeURIComponent(m.fixtureId)}`, { method: "DELETE", credentials: "include" })
        : await fetch("/api/member/open-matches", { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fixtureId: m.fixtureId }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Failed");
      toast.success(m.interested ? "Withdrawn" : "Thanks, the coordinator has been told you can do this match");
      await load();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Failed");
    } finally {
      setBusy(null);
    }
  };

  if (!rows || rows.length === 0) return null;
  return (
    <section className="space-y-3">
      <h2 className="text-xs font-black uppercase tracking-widest text-slate-400">Matches that need officials</h2>
      {rows.map((m) => (
        <div key={m.fixtureId} className="flex flex-col gap-3 rounded-2xl border-2 border-slate-100 bg-white p-5 shadow-sm sm:flex-row sm:items-center">
          <div className="min-w-0 flex-1">
            <p className="text-base font-black text-slate-800">{m.round ? `Round ${m.round}` : "Match"} · {m.open} {m.open === 1 ? "spot" : "spots"} open{m.reserveNeeded ? ", including the reserve umpire" : ""}</p>
            <p className="text-xs font-semibold text-slate-500">{when(m.scheduledStart)}</p>
            {m.venueName && <p className="mt-0.5 flex items-center gap-1 text-xs font-semibold text-slate-400"><MapPin size={12} />{m.venueName}</p>}
            {!m.canDo && <p className="mt-1 text-xs font-semibold text-amber-700">Not available to you: {m.reasons[0]}</p>}
          </div>
          {m.canDo || m.interested ? (
            <button disabled={busy === m.fixtureId} onClick={() => void toggle(m)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-black disabled:opacity-60 ${m.interested ? "border-2 border-teal-200 bg-teal-50 text-teal-700" : "bg-teal-600 text-white hover:bg-teal-700"}`}>
              <Hand size={14} /> {m.interested ? "You said you can do this (withdraw)" : "I can do this"}
            </button>
          ) : null}
        </div>
      ))}
    </section>
  );
}
