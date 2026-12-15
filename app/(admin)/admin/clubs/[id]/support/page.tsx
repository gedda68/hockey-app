"use client";

/** /admin/clubs/[id]/support — read-only support view of one club. */

import { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import type { ClubSupport } from "@/lib/clubs/supportView";

const dollars = (c: number) => `$${(c / 100).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (s: string | null) => (s ? new Date(s).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" }) : "never");

export default function ClubSupportPage() {
  const { id } = useParams<{ id: string }>();
  const [d, setD] = useState<ClubSupport | null>(null);
  const [err, setErr] = useState("");
  useEffect(() => { (async () => {
    const r = await fetch(`/api/admin/clubs/${encodeURIComponent(id)}/support`, { credentials: "include" });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) setErr(j.error ?? "Couldn't load the club."); else setD(j);
  })(); }, [id]);

  if (err) return <p className="p-6 font-bold text-red-700">{err}</p>;
  if (!d) return <p className="p-6 text-slate-500">Loading…</p>;
  const f = d.facts;
  const open = d.setup.checks.filter((c) => !c.done);

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link href="/admin/clubs" className="font-bold text-slate-600">Clubs</Link><span className="text-slate-400">/</span>
        <span className="font-bold text-[var(--brand-ink,#06054e)]">{d.club.name}: support view</span>
      </div>
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-[var(--brand-ink,#06054e)]">{d.club.name}</h1>
          <p className="text-sm font-semibold text-slate-600">{d.club.active ? "Active" : "Not active"} · {d.club.parentAssociationId || "No association"} · read only</p>
        </div>
        <div className="flex gap-2 text-sm font-black">
          <Link href={`/admin/clubs/${encodeURIComponent(id)}/edit`} className="rounded-xl border-2 border-slate-300 px-3 py-2">Club details</Link>
          <Link href="/admin/club-health" className="rounded-xl border-2 border-slate-300 px-3 py-2">Club health</Link>
        </div>
      </div>

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-black">Setup: {d.setup.done} of {d.setup.total} done</h2>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full bg-emerald-500" style={{ width: `${(d.setup.done / d.setup.total) * 100}%` }} /></div>
        <ul className="mt-3 space-y-1.5 text-sm">
          {d.setup.checks.map((c) => <li key={c.id} className={c.done ? "text-slate-600" : "font-bold text-amber-800"}>{c.done ? "✓" : "○"} {c.label}{!c.done && <span className="block pl-5 text-xs font-semibold text-slate-600">{c.fix}</span>}</li>)}
        </ul>
        {open.length === 0 && <p className="mt-2 text-sm font-bold text-emerald-700">Nothing left to set up.</p>}
      </section>

      {f && (
        <section className="grid gap-3 sm:grid-cols-4">
          {[
            ["Teams", f.teams, ""],
            ["Rostered, not financial", f.rosteredNotFinancial, f.rosteredNotFinancial > 0 ? "bg-amber-50" : ""],
            ["Owes the association", dollars(f.owesAssociation?.totalCents ?? 0), (f.owesAssociation?.overdueCents ?? 0) > 0 ? "bg-red-50" : ""],
            ["Plan requests waiting", f.planRequests, f.planRequests > 0 ? "bg-amber-50" : ""],
          ].map(([l, v, bg]) => <div key={String(l)} className={`rounded-2xl border border-slate-200 p-4 ${bg || "bg-white"}`}><p className="text-3xl font-black tabular-nums">{String(v)}</p><p className="text-xs font-black uppercase tracking-wide text-slate-600">{String(l)}</p></div>)}
        </section>
      )}

      {f?.health && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="text-lg font-black">Data health: {f.health.score}%</h2>
          {f.health.issues.length === 0 ? <p className="mt-1 text-sm font-bold text-emerald-700">No problems found.</p> : (
            <ul className="mt-2 space-y-1 text-sm">{f.health.issues.map((i) => <li key={i.id}><span className="font-black tabular-nums">{i.count}</span> {i.title} <span className="text-xs font-bold uppercase text-slate-500">{i.severity}</span></li>)}</ul>
          )}
        </section>
      )}

      {f && f.matches.length > 0 && (
        <section className="rounded-2xl border border-slate-200 bg-white p-4">
          <h2 className="text-lg font-black">Matches in the next 7 days</h2>
          <ul className="mt-2 space-y-1 text-sm">{f.matches.map((m, i) => <li key={i}>{m.teamName} v {m.opponent} · {m.when} · {m.named} named{(m.waiting ?? 0) > 0 ? `, ${m.waiting} still to answer` : ""}</li>)}</ul>
        </section>
      )}

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-black">Administrators</h2>
        {d.admins.length === 0 ? <p className="mt-1 text-sm font-bold text-amber-800">No one has an admin login for this club.</p> : (
          <table className="mt-2 w-full text-sm"><thead><tr className="text-left text-xs font-black uppercase tracking-wide text-slate-500"><th className="py-1">Name</th><th>Email</th><th>Role</th><th>Last signed in</th></tr></thead>
            <tbody>{d.admins.map((a) => <tr key={a.email} className="border-t border-slate-100"><td className="py-1.5 font-bold">{a.name}</td><td>{a.email}</td><td>{a.role}</td><td>{when(a.lastLogin)}</td></tr>)}</tbody></table>
        )}
      </section>

      <section className="rounded-2xl border border-slate-200 bg-white p-4">
        <h2 className="text-lg font-black">Recent changes</h2>
        {d.recent.length === 0 ? <p className="mt-1 text-sm text-slate-500">Nothing recorded yet.</p> : <ul className="mt-2 space-y-1 text-sm">{d.recent.map((r, i) => <li key={i}><span className="text-xs font-bold text-slate-500">{when(r.when)}</span> · {r.summary} <span className="text-xs text-slate-500">({r.who || "system"})</span></li>)}</ul>}
      </section>
    </div>
  );
}
