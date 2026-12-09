"use client";

// Admin → Teams → New team. Pick the club (only clubs this person may manage are listed), then fill in the team on that club's form.

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, Search, Users } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";

type ClubRow = { id: string; slug?: string; name: string; shortName?: string; logo?: string };

export default function NewTeamPage() {
  const router = useRouter();
  const [clubs, setClubs] = useState<ClubRow[] | null>(null);
  const [error, setError] = useState("");
  const [q, setQ] = useState("");

  useEffect(() => {
    let live = true;
    fetch("/api/admin/clubs?limit=500&status=active", { cache: "no-store" })
      .then(async (r) => { if (!r.ok) throw new Error(); return r.json(); })
      .then((j) => {
        if (!live) return;
        const rows: ClubRow[] = ((j.clubs ?? []) as ClubRow[]).map((c) => ({ id: c.id, slug: c.slug, name: c.name, shortName: c.shortName, logo: c.logo }));
        setClubs(rows);
        // A club administrator manages one club: go straight to its form.
        if (rows.length === 1) router.replace(`/clubs/${rows[0].slug || rows[0].id}/teams/new`);
      })
      .catch(() => { if (live) setError("Could not load your clubs. Try again in a moment."); });
    return () => { live = false; };
  }, [router]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (clubs ?? []).filter((c) => !t || `${c.name} ${c.shortName ?? ""}`.toLowerCase().includes(t));
  }, [clubs, q]);

  return (
    <div className="space-y-5 px-4 pb-10 pt-3 md:px-6">
      <PageHeader eyebrow="Teams" title="New team" subtitle="Choose the club the team belongs to." aside={
        <Link href="/admin/teams" className="inline-flex items-center gap-1.5 rounded-xl bg-white/15 px-4 py-2 text-xs font-black uppercase tracking-widest hover:bg-white/25"><ArrowLeft className="h-4 w-4" />All teams</Link>
      } />
      {error && <p role="alert" className="rounded-2xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{error}</p>}
      {!clubs && !error && <p className="rounded-2xl bg-white px-4 py-10 text-center text-sm font-bold text-slate-500 shadow-sm">Loading clubs…</p>}
      {clubs && (
        <section className="rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-100">
          <label className="relative block">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
            <span className="sr-only">Search clubs</span>
            <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search clubs" className="w-full rounded-xl border border-slate-200 py-2.5 pl-9 pr-3 text-sm font-semibold outline-none focus:ring-2 focus:ring-[var(--brand-accent,#facc15)]" />
          </label>
          {shown.length === 0 ? (
            <p className="mt-6 text-center text-sm font-bold text-slate-500">{clubs.length === 0 ? "You don't manage any clubs yet." : "No club matches that search."}</p>
          ) : (
            <ul className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {shown.map((c) => (
                <li key={c.id}>
                  <Link href={`/clubs/${c.slug || c.id}/teams/new`} className="flex items-center gap-3 rounded-2xl border border-slate-100 bg-slate-50/70 p-3 transition hover:border-slate-300 hover:bg-white">
                    {c.logo
                      // eslint-disable-next-line @next/next/no-img-element -- club logo
                      ? <img src={c.logo} alt="" className="h-10 w-10 rounded-full bg-white object-contain p-0.5 ring-1 ring-slate-200" />
                      : <span className="flex h-10 w-10 items-center justify-center rounded-full bg-white ring-1 ring-slate-200"><Users className="h-5 w-5 text-slate-400" aria-hidden /></span>}
                    <span className="min-w-0"><span className="block truncate text-sm font-black text-[var(--brand-ink,#06054e)]">{c.name}</span><span className="block text-[11px] font-bold uppercase tracking-wide text-slate-500">Create a team</span></span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}
    </div>
  );
}
