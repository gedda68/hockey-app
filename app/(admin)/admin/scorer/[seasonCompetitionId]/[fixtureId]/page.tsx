// The phone scorer screen for a league match. The screen itself is shared with rep tournament games.
"use client";

import { useState } from "react";
import { useParams } from "next/navigation";
import ScorerScreen, { type Ctx } from "@/components/admin/scorer/ScorerScreen";

/** Which goalkeeper is in goal now. Shown when a team named two keepers; a bonus attempt faces the one on the field. */
function KeeperInGoal({ ctx, base, reload }: { ctx: Ctx; base: string; reload: () => void }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState("");
  const sides = [
    { teamId: ctx.homeTeamId, name: ctx.homeTeamName, keepers: (ctx.homePlayed ?? []).filter((p) => p.isGoalkeeper), on: ctx.homeKeeperOnField },
    { teamId: ctx.awayTeamId, name: ctx.awayTeamName, keepers: (ctx.awayPlayed ?? []).filter((p) => p.isGoalkeeper), on: ctx.awayKeeperOnField },
  ];
  async function choose(teamId: string, memberId: string) {
    setBusy(true); setMsg("");
    try {
      const r = await fetch(`${base}/match-events/keeper`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ teamId, memberId }) });
      if (!r.ok) setMsg(((await r.json().catch(() => ({}))) as { error?: string }).error ?? "Couldn't change the goalkeeper.");
    } catch { setMsg("No connection. Try again."); }
    setBusy(false); reload();
  }
  const missing = sides.filter((s) => s.keepers.length === 0 && (s.teamId === ctx.homeTeamId ? ctx.homePlayed : ctx.awayPlayed) !== null);
  const swappable = sides.filter((s) => s.keepers.length > 1);
  if (swappable.length === 0 && missing.length === 0 && !msg) return null;
  return (
    <div className="mx-auto mt-3 max-w-3xl rounded-2xl border border-slate-200 bg-white p-3">
      <p className="text-sm font-black text-slate-900">Goalkeeper in goal</p>
      {missing.map((s) => <p key={s.teamId} className="text-xs font-bold text-amber-700">{s.name} has no goalkeeper in its match line-up.</p>)}
      {swappable.map((s) => (
        <div key={s.teamId} className="mt-2">
          <p className="text-xs font-black uppercase tracking-wide text-slate-500">{s.name}</p>
          <div className="mt-1 flex flex-wrap gap-2">
            {s.keepers.map((k) => (
              <button key={k.memberId} disabled={busy} onClick={() => void choose(s.teamId, k.memberId)} className={`rounded-xl border-2 px-3 py-2 text-sm font-bold ${s.on === k.memberId ? "border-violet-700 bg-violet-700 text-white" : "border-slate-200 text-slate-800"}`}>{k.displayName}</button>
            ))}
          </div>
        </div>
      ))}
      {swappable.length > 0 && <p className="mt-2 text-xs text-slate-500">Tap the keeper who has just gone in goal. A bonus attempt faces whoever is shown here.</p>}
      {msg && <p className="mt-1 text-xs font-bold text-red-700">{msg}</p>}
    </div>
  );
}

export default function ScorerMatchPage() {
  const { seasonCompetitionId, fixtureId } = useParams<{ seasonCompetitionId: string; fixtureId: string }>();
  const base = `/api/admin/season-competitions/${encodeURIComponent(seasonCompetitionId)}/fixtures/${encodeURIComponent(fixtureId)}`;
  return (
    <ScorerScreen
      base={base}
      ctxUrl={`${base}/match-events-context`}
      eventUrl={`${base}/match-events/event`}
      storeKey={`scorer:${fixtureId}`}
      backHref="/admin/scorer"
      suggestions
      renderExtra={({ ctx, reload }) => <KeeperInGoal ctx={ctx} base={base} reload={reload} />}
    />
  );
}
