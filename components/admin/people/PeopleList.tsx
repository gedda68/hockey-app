"use client";

// Active umpires, technical officials or coaches. Officials also show their next appointments.
// Inactive people are not listed (the API filters them out).

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Loader2, Search } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import type { Allocation, PeopleKind, PersonRow } from "@/lib/people/directory";

const COPY: Record<PeopleKind, { eyebrow: string; title: string; subtitle: string }> = {
  umpires: { eyebrow: "Officials", title: "Umpires", subtitle: "Active umpires and their next appointments" },
  "technical-officials": { eyebrow: "Officials", title: "Technical Officials", subtitle: "Active technical officials and their next appointments" },
  coaches: { eyebrow: "Coaching", title: "Coaches", subtitle: "Active coaches" },
};

const STATUS: Record<string, string> = { assigned: "Awaiting reply", offered: "Awaiting reply", accepted: "Accepted" };

function when(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });
}

function AllocationLine({ a }: { a: Allocation }) {
  return (
    <li className="text-xs text-slate-600">
      <span className="font-bold text-slate-800">{when(a.scheduledStart)}</span>
      {a.round ? ` · Round ${a.round}` : ""}{a.venueName ? ` · ${a.venueName}` : ""} · {a.slot}{" "}
      <span className={a.status === "accepted" ? "text-emerald-700" : "text-amber-700"}>({STATUS[a.status] ?? a.status})</span>
    </li>
  );
}

export default function PeopleList({ kind }: { kind: PeopleKind }) {
  const copy = COPY[kind];
  const official = kind !== "coaches";
  const [people, setPeople] = useState<PersonRow[] | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    let live = true;
    fetch(`/api/admin/people/${kind}`, { credentials: "include" })
      .then(async (r) => {
        const d = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(d.error ?? "Could not load the list");
        if (live) setPeople(d.people ?? []);
      })
      .catch((e) => live && setError(e instanceof Error ? e.message : "Could not load the list"));
    return () => { live = false; };
  }, [kind]);

  const shown = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (people ?? []).filter((p) => !s || `${p.name} ${p.clubName} ${p.email}`.toLowerCase().includes(s));
  }, [people, q]);

  return (
    <div className="space-y-4 p-4">
      <PageHeader eyebrow={copy.eyebrow} title={copy.title} subtitle={people ? `${copy.subtitle} · ${people.length} active` : copy.subtitle} />
      <div className="relative max-w-sm">
        <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden="true" />
        <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, club or email" aria-label={`Search ${copy.title}`}
          className="w-full rounded-xl border-2 border-slate-200 py-2 pl-9 pr-3 text-sm focus:border-[var(--brand-ink,#06054e)] focus:outline-none" />
      </div>
      {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {!people && !error && <p className="flex items-center gap-2 text-sm text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>}
      {people && (
        <div className="overflow-x-auto rounded-2xl border border-slate-100 bg-white shadow-sm">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 text-[11px] font-black uppercase tracking-wide text-slate-500">
              <tr>
                <th className="px-4 py-3">Name</th>
                <th className="px-4 py-3">Club</th>
                <th className="px-4 py-3">Contact</th>
                {official && <th className="px-4 py-3">Next appointments</th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {shown.map((p) => (
                <tr key={p.memberId} className="align-top">
                  <td className="px-4 py-3 font-bold text-[var(--brand-ink,#06054e)]">
                    <Link href={`/admin/members/${encodeURIComponent(p.memberId)}`} className="hover:underline">{p.name}</Link>
                    {p.level && <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black uppercase text-slate-600">{p.level}</span>}
                  </td>
                  <td className="px-4 py-3 text-slate-600">{p.clubName || "—"}</td>
                  <td className="px-4 py-3 text-xs text-slate-600">{p.email || "—"}{p.phone ? <><br />{p.phone}</> : null}</td>
                  {official && (
                    <td className="px-4 py-3">
                      {p.allocations.length === 0 ? <span className="text-xs text-slate-400">No upcoming appointments</span> : <ul className="space-y-1">{p.allocations.map((a, i) => <AllocationLine key={`${a.fixtureId}-${i}`} a={a} />)}</ul>}
                    </td>
                  )}
                </tr>
              ))}
              {shown.length === 0 && <tr><td colSpan={official ? 4 : 3} className="px-4 py-8 text-center text-sm text-slate-400">{q ? "No one matches that search." : `No active ${copy.title.toLowerCase()}.`}</td></tr>}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
