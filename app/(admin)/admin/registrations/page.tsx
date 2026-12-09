"use client";

// Admin → People → Registrations: how many people are registered with the association this season, by status and by
// club, with the full list underneath.

import { useEffect, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";
import RegistrationsTable from "@/components/admin/registrations/RegistrationsTable";

type Summary = {
  season: number | null; seasons: number[]; total: number;
  byStatus: { status: string; count: number; fees: number }[];
  byClub: { clubId: string; name: string; logo?: string; total: number; byStatus: Record<string, number> }[];
};

const label = (s: string) => s.replace(/[-_]/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
const money = (n: number) => `$${Math.round(n).toLocaleString("en-AU")}`;

export default function RegistrationsPage() {
  const [season, setSeason] = useState("");
  const [data, setData] = useState<Summary | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    fetch(`/api/admin/association-registrations/summary${season ? `?season=${season}` : ""}`, { cache: "no-store" })
      .then(async (r) => { if (!r.ok) throw new Error((await r.json().catch(() => ({}))).error || "failed"); return r.json(); })
      .then((j: Summary) => { if (live) { setData(j); setError(""); } })
      .catch((e) => { if (live) setError(e instanceof Error && e.message !== "failed" ? e.message : "Could not load the registration totals."); });
    return () => { live = false; };
  }, [season]);

  return (
    <div className="space-y-5 px-4 pb-10 pt-3 md:px-6">
      <PageHeader eyebrow="People" title="Registrations" subtitle="Who is registered with the association this season, and through which club." aside={
        data && data.seasons.length > 0 ? (
          <label className="text-[10px] font-black uppercase tracking-widest">Season
            <select value={season || String(data.season ?? "")} onChange={(e) => setSeason(e.target.value)} className="ml-2 rounded-lg px-2 py-1 text-sm font-bold text-slate-800">
              {data.seasons.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </label>
        ) : undefined
      } />
      {error && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{error}</p>}
      {!data && !error && <p className="rounded-2xl bg-white px-4 py-10 text-center text-sm font-bold text-slate-500 shadow-sm">Loading…</p>}
      {data && data.total === 0 && <p className="rounded-2xl bg-white px-4 py-10 text-center text-sm font-bold text-slate-500 shadow-sm">No registrations have been recorded yet.</p>}
      {data && data.total > 0 && (
        <>
          <section aria-label="Totals" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100"><p className="text-[10px] font-black uppercase tracking-widest text-slate-500">Registered</p><p className="text-3xl font-black text-[var(--brand-ink,#06054e)]">{data.total.toLocaleString("en-AU")}</p></div>
            {data.byStatus.slice(0, 3).map((s) => (
              <div key={s.status} className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-100"><p className="text-[10px] font-black uppercase tracking-widest text-slate-500">{label(s.status)}</p><p className="text-3xl font-black text-[var(--brand-ink,#06054e)]">{s.count.toLocaleString("en-AU")}</p>{s.fees > 0 && <p className="text-xs font-bold text-slate-500">{money(s.fees)} in fees</p>}</div>
            ))}
          </section>
          <section className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
            <h2 className="mb-3 text-xs font-black uppercase tracking-widest text-slate-500">By club</h2>
            <ul className="divide-y divide-slate-100">
              {data.byClub.map((c) => (
                <li key={c.clubId || "none"} className="flex items-center gap-3 py-2">
                  {c.logo
                    // eslint-disable-next-line @next/next/no-img-element -- club logo
                    ? <img src={c.logo} alt="" className="h-8 w-8 rounded-full bg-white object-contain ring-1 ring-slate-200" />
                    : <span className="h-8 w-8 rounded-full bg-slate-100" aria-hidden />}
                  <span className="min-w-0 flex-1 truncate text-sm font-black text-slate-800">{c.name}</span>
                  <span className="hidden gap-2 text-[11px] font-bold text-slate-500 sm:flex">{Object.entries(c.byStatus).map(([k, v]) => <span key={k}>{label(k)} {v}</span>)}</span>
                  <span className="w-14 text-right text-sm font-black text-[var(--brand-ink,#06054e)]">{c.total}</span>
                </li>
              ))}
            </ul>
          </section>
        </>
      )}
      <RegistrationsTable title="All registrations" subtitle="Every member registered with the association, with the fee for each." endpoint="/api/admin/association-registrations" hideRoles />
    </div>
  );
}
