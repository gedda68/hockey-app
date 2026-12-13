"use client";
// Oversight for a parent body: how the clubs under it are doing, as counts. No names, no private records.

import { Fragment, use, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import PageHeader from "@/components/admin/PageHeader";

import BackLink from "@/components/ui/BackLink";
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const btn = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide bg-[var(--brand-frame,#06054e)] text-white disabled:opacity-40";
const ghost = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide border-2 border-slate-300 text-slate-700 disabled:opacity-40";
const LIGHT: Record<string, { text: string; cls: string }> = {
  green: { text: "On track", cls: "bg-emerald-100 text-emerald-800" },
  amber: { text: "Needs attention", cls: "bg-amber-100 text-amber-800" },
  red: { text: "Action needed", cls: "bg-red-100 text-red-800" },
};

export default function OversightPage({ params }: { params: Promise<{ associationId: string }> }) {
  const { associationId } = use(params);
  const base = `/api/admin/associations/${associationId}/oversight`;
  const [d, setD] = useState<Doc | null>(null);
  const [err, setErr] = useState("");
  const [health, setHealth] = useState<Record<string, Doc | "loading">>({});
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => { fetch(base).then(async (r) => { const j = await r.json().catch(() => ({})); if (r.ok) setD(j); else setErr(j.error ?? "Could not load"); }).catch(() => setErr("Could not load")); }, [base]);

  const check = useCallback(async (clubId: string) => {
    setHealth((h) => ({ ...h, [clubId]: "loading" }));
    const r = await fetch(`${base}?clubId=${encodeURIComponent(clubId)}`);
    const j = await r.json().catch(() => ({}));
    setHealth((h) => { const n = { ...h }; if (r.ok) n[clubId] = j; else delete n[clubId]; return n; });
  }, [base]);

  async function checkAll() { for (const c of (d?.clubs ?? []) as Doc[]) if (!health[c.clubId]) await check(c.clubId); }

  if (!d) return <div className="p-8 text-sm font-semibold text-slate-500">{err || "Loading…"}</div>;
  const t = d.totals as Doc;
  const tile = (label: string, v: number) => <div key={label} className="rounded-2xl border-2 border-slate-200 bg-white p-3"><div className="text-2xl font-black text-[var(--brand-ink,#06054e)]">{v}</div><div className="text-xs font-black uppercase text-slate-500">{label}</div></div>;

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PageHeader eyebrow="Association" title={`Oversight: ${d.name}`} subtitle="How the clubs under this body are doing. Totals and counts only; private records stay with each club." />
      <div className="mx-auto max-w-6xl space-y-4 px-4 py-6">
        <div className="flex flex-wrap items-center gap-3">
          <BackLink href={`/admin/associations/${associationId}`}>Back to the association</BackLink>
          <Link href="/admin/onboarding" className="text-xs font-black uppercase text-[var(--brand-ink,#06054e)] underline">Set up a new club</Link>
        </div>
        {d.truncated && <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm font-bold text-amber-800">Showing the first 300 clubs.</p>}
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 lg:grid-cols-7" aria-label="Totals">
          {tile("Clubs", t.clubs)}{tile("Members", t.members)}{tile("Active members", t.activeMembers)}{tile("Also play here (not counted above)", t.alsoPlayHere ?? 0)}{tile("Teams", t.teams)}{tile("Open incidents", t.openIncidents)}{tile("Open breaches", t.openBreaches)}{tile("Open cases", t.openCases)}
        </div>

        <section className="rounded-2xl border-2 border-slate-200 bg-white p-4" aria-labelledby="clubs">
          <div className="flex items-center justify-between"><h2 id="clubs" className="text-lg font-black text-slate-900">Clubs</h2><button className={ghost} onClick={checkAll}>Check compliance for all</button></div>
          <div className="mt-2 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="text-xs font-black uppercase text-slate-500"><th className="py-1">Club</th><th>Members</th><th>Teams</th><th>Incidents</th><th>Breaches</th><th>Cases</th><th>Setup</th><th>Compliance</th></tr></thead>
              <tbody>
                {(d.clubs as Doc[]).map((c) => {
                  const h = health[c.clubId];
                  const lit = h && h !== "loading" ? LIGHT[h.light as string] : null;
                  const left = (c.setup.steps as Doc[]).filter((s) => !s.done);
                  return (
                    <Fragment key={c.clubId}>
                      <tr className="border-t border-slate-100 align-top">
                        <td className="py-1.5 font-bold">{c.name}<div className="text-[11px] font-semibold text-slate-500">{c.associationName}</div></td>
                        <td>{c.members} <span className="text-xs text-slate-500">({c.activeMembers} active{c.alsoPlayHere ? `, plus ${c.alsoPlayHere} from other clubs` : ""})</span></td><td>{c.teams}</td><td>{c.openIncidents}</td><td>{c.openBreaches}</td><td>{c.openCases}</td>
                        <td><span title={left.map((s: Doc) => s.label).join(", ")} className="font-bold">{c.setup.done}/{c.setup.total}</span>{c.newlyOnboarded && left.length > 0 && <div className="text-[11px] font-semibold text-slate-500">Next: {left[0].label}</div>}</td>
                        <td>
                          {h === "loading" ? <span className="text-xs font-semibold text-slate-500">Checking…</span>
                            : lit ? <button className={`rounded-lg px-2 py-1 text-xs font-black ${lit.cls}`} aria-expanded={open === c.clubId} onClick={() => setOpen(open === c.clubId ? null : c.clubId)}>{lit.text}</button>
                            : <button className={ghost} onClick={() => check(c.clubId)}>Check</button>}
                        </td>
                      </tr>
                      {open === c.clubId && h && h !== "loading" && (
                        <tr><td colSpan={8} className="bg-slate-50 px-3 py-2">
                          <ul className="grid gap-1 sm:grid-cols-2 text-xs font-semibold">
                            {(h.checks as Doc[]).filter((k) => k.count > 0).map((k) => <li key={k.id} className="flex justify-between gap-2"><span>{k.title}</span><span className="font-black">{k.count} <span className="font-semibold text-slate-500">({k.severity})</span></span></li>)}
                            {!(h.checks as Doc[]).some((k) => k.count > 0) && <li>Nothing outstanding.</li>}
                          </ul>
                        </td></tr>)}
                    </Fragment>);
                })}
              </tbody>
            </table>
            {!(d.clubs as Doc[]).length && <p className="py-2 text-sm font-semibold text-slate-500">No clubs under this association yet.</p>}
          </div>
        </section>
        <button className={btn} onClick={() => window.print()}>Print</button>
      </div>
    </div>
  );
}
