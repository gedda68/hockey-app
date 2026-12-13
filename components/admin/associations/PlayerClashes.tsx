"use client";

import { useEffect, useState } from "react";

interface Match { fixtureId: string; teamName: string; clubName: string; start: string; label: string }
interface Clash { memberId: string; playerName: string; severity: "block" | "warn"; kind: string; message: string; matches: Match[] }
const when = (iso: string) => new Date(iso).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

export default function PlayerClashes({ associationId }: { associationId: string }) {
  const [days, setDays] = useState(14);
  const [loaded, setLoaded] = useState<{ key: string; rows: Clash[] } | null>(null);
  const key = `${associationId}|${days}`;
  const rows = loaded?.key === key ? loaded.rows : null;
  useEffect(() => {
    fetch(`/api/admin/associations/${encodeURIComponent(associationId)}/player-clashes?days=${days}`).then((r) => (r.ok ? r.json() : null)).then((d) => setLoaded({ key, rows: d?.clashes ?? [] })).catch(() => setLoaded({ key, rows: [] }));
  }, [associationId, days, key]);
  return (
    <div className="grid max-w-4xl gap-4">
      <label className="flex items-center gap-3 text-sm font-black text-[var(--brand-ink,#06054e)]">
        Look ahead
        <select value={days} onChange={(e) => setDays(Number(e.target.value))} className="rounded-xl border-2 border-slate-200 px-3 py-2 font-bold">
          {[7, 14, 30, 60].map((d) => <option key={d} value={d}>{d} days</option>)}
        </select>
      </label>
      <p className="rounded-2xl border-2 border-slate-200 bg-slate-50 p-4 text-sm font-semibold text-slate-700">
        A player on two team lists whose matches overlap cannot play both (red). Two matches on the same day are shown as a warning (amber).
        Where a match squad has been entered, the squad is used; otherwise the whole team list is.
      </p>
      {!rows && <p className="text-sm font-semibold text-slate-500">Checking…</p>}
      {rows?.length === 0 && <p className="text-sm font-semibold text-slate-600">No clashes in the next {days} days.</p>}
      {rows?.map((c, i) => (
        <section key={`${c.memberId}-${i}`} className={`rounded-2xl border-2 p-5 ${c.severity === "block" ? "border-red-300 bg-red-50" : "border-amber-300 bg-amber-50"}`}>
          <p className="font-black text-[var(--brand-ink,#06054e)]">{c.playerName} <span className="text-xs uppercase text-slate-600">· {c.severity === "block" ? "Overlapping matches" : "Same day"}</span></p>
          <ul className="mt-2 grid gap-1 text-sm font-semibold text-slate-700">
            {c.matches.map((m) => <li key={m.fixtureId}>{m.teamName} ({m.clubName}) · {m.label} · {when(m.start)}</li>)}
          </ul>
        </section>
      ))}
    </div>
  );
}
