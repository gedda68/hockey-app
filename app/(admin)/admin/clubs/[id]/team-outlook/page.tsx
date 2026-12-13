// Team outlook: each team's next games, who is away, whether a side can be fielded, and a one-tap reminder to the squad.
"use client";

import { useCallback, useEffect, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { Loader2 } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import type { MatchOutlook } from "@/lib/teams/outlookServer";

const TONE = { ok: "bg-emerald-100 text-emerald-800", tight: "bg-amber-100 text-amber-800", short: "bg-red-100 text-red-700", forfeit: "bg-red-600 text-white" } as const;
const when = (iso: string) => new Date(iso).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Australia/Brisbane" });

export default function TeamOutlookPage() {
  const { id } = useParams<{ id: string }>();
  const [rows, setRows] = useState<MatchOutlook[] | null>(null);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState("");

  const load = useCallback(async () => {
    const r = await fetch(`/api/admin/clubs/${encodeURIComponent(id)}/team-outlook`, { credentials: "include" });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) setError(d.error || "Couldn't load your matches"); else setRows(d.matches);
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  async function remind(m: MatchOutlook) {
    const key = `${m.fixtureId}|${m.teamId}`;
    setBusy(key); setMsg("");
    try {
      const r = await fetch(`/api/admin/clubs/${encodeURIComponent(id)}/team-outlook`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fixtureId: m.fixtureId, teamId: m.teamId }) });
      const d = await r.json().catch(() => ({}));
      setMsg(r.ok ? (d.reminded ? `Reminder sent to ${d.told} ${d.told === 1 ? "person" : "people"} who haven't answered.` : `Asked the squad: ${d.told} ${d.told === 1 ? "email" : "emails"} sent. Players (and a child's guardians) answer I'm in, Maybe or Can't make it.`) : d.error || "That didn't work.");
      if (r.ok) await load();
    } finally { setBusy(""); }
  }

  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 sm:p-6">
      <PageHeader eyebrow="Team manager" title="Team outlook" subtitle="Your next two weeks of games: who has marked themselves away and whether you can field a side." />
      <Link href={`/admin/clubs/${encodeURIComponent(id)}/match-rosters`} className="inline-block text-sm font-bold text-slate-600 underline">Name the squad →</Link>
      {msg && <p role="status" className="rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-800">{msg}</p>}
      {error && <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p>}
      {!rows && !error && <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>}
      {rows?.length === 0 && <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm font-semibold text-slate-500">No games in the next two weeks.</p>}
      {rows?.map((m) => (
        <article key={`${m.fixtureId}|${m.teamId}`} className="space-y-2 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-black text-slate-900">{m.teamName} <span className="font-semibold text-slate-500">{m.home ? "v" : "at"}</span> {m.opponent}</h2>
              <p className="text-xs font-semibold text-slate-500">{m.when} · {when(m.start)}{m.venue ? ` · ${m.venue}` : ""}</p>
            </div>
            <span className={`rounded-full px-3 py-1 text-xs font-black ${TONE[m.outlook.level]}`}>{m.outlook.text}</span>
          </div>
          {m.note && <p className="text-sm font-bold text-amber-700">{m.note}</p>}
          {m.away.length > 0 && <p className="text-sm font-semibold text-slate-600">Can&apos;t play: {m.away.map((a) => a.name + (a.note ? ` (${a.note})` : "")).join(", ")}</p>}
          <div className="flex flex-wrap gap-2 pt-1">
            <button type="button" disabled={busy === `${m.fixtureId}|${m.teamId}`} onClick={() => remind(m)} className="rounded-xl bg-[var(--brand-ink,#06054e)] px-4 py-2 text-sm font-black text-white disabled:opacity-50">{m.asked ? "Remind those who haven't answered" : "Ask squad: can you play?"}</button>
          </div>
        </article>
      ))}
    </div>
  );
}
