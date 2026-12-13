// The family account: you and the people you are a parent/guardian of, in one place.

"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/AuthContext";
import { Loader2 } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import type { FamilyView } from "@/lib/family/account";

const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const when = (iso: string) => new Date(iso).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Australia/Brisbane" });

export default function FamilyAccountPage() {
  const router = useRouter();
  const { user } = useAuth();
  useEffect(() => { if (user?.family && !user.family.hasChildren) router.replace("/admin/dashboard"); }, [user?.family, router]);
  const [view, setView] = useState<FamilyView | null>(null);
  useEffect(() => {
    fetch("/api/member/family-account", { credentials: "include" }).then((r) => (r.ok ? r.json() : { people: [], owingCents: 0, waitingCount: 0 })).then(setView).catch(() => setView({ people: [], owingCents: 0, waitingCount: 0 }));
  }, []);

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
      <PageHeader eyebrow="Family" title="Family account" subtitle="You and the people you are a parent or guardian of: clubs, teams, fees, next match and what needs your answer." />
      {view === null ? (
        <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div>
      ) : view.people.length === 0 ? (
        <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-8 text-center text-sm font-semibold text-slate-500">Nothing to show yet. Ask your club registrar to link you as a parent or guardian on your child&apos;s record.</p>
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-2">
            <div className={`rounded-2xl border-2 p-4 ${view.owingCents > 0 ? "border-amber-300 bg-amber-50" : "border-emerald-200 bg-emerald-50"}`}>
              <p className="text-xs font-black uppercase text-slate-600">Owing across the family</p>
              <p className="text-2xl font-black text-[var(--brand-ink,#06054e)]">{money(view.owingCents)}</p>
              {view.owingCents > 0 && <Link href="/admin/my-fees" className="text-sm font-black text-[var(--brand-ink,#06054e)] underline">Pay in My fees</Link>}
            </div>
            <div className={`rounded-2xl border-2 p-4 ${view.waitingCount > 0 ? "border-amber-300 bg-amber-50" : "border-slate-200 bg-white"}`}>
              <p className="text-xs font-black uppercase text-slate-600">Waiting for you</p>
              <p className="text-2xl font-black text-[var(--brand-ink,#06054e)]">{view.waitingCount}</p>
            </div>
          </section>
          {view.people.map((p) => (
            <section key={p.memberId} className="rounded-2xl border-2 border-slate-100 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-black text-[var(--brand-ink,#06054e)]">{p.name}{p.isMe && <span className="ml-2 text-xs font-bold uppercase text-slate-500">You</span>}{p.age !== null && <span className="ml-2 text-sm font-semibold text-slate-500">{p.age}</span>}</h2>
              <dl className="mt-2 grid gap-1 text-sm font-semibold text-slate-700">
                <div><dt className="inline font-black">Main club: </dt><dd className="inline">{p.mainClub ?? "Not registered"}{p.status ? ` (${p.status})` : ""}</dd></div>
                {p.alsoPlaysFor.length > 0 && <div><dt className="inline font-black">Also plays for: </dt><dd className="inline">{p.alsoPlaysFor.join("; ")}</dd></div>}
                <div><dt className="inline font-black">Teams: </dt><dd className="inline">{p.teams.length ? p.teams.map((t) => `${t.name}${t.clubName ? ` (${t.clubName})` : ""}`).join(", ") : "None yet"}</dd></div>
                <div><dt className="inline font-black">Next match: </dt><dd className="inline">{p.nextMatch ? `${when(p.nextMatch.start)}${p.nextMatch.teamName ? `, ${p.nextMatch.teamName}` : ""}` : "None scheduled"}</dd></div>
                <div><dt className="inline font-black">Owing: </dt><dd className="inline">{money(p.owingCents)}</dd></div>
              </dl>
              {p.waiting.length > 0 && (
                <ul className="mt-3 grid gap-2">
                  {p.waiting.map((w, i) => <li key={i}><Link href={w.link} className="block rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-900 hover:bg-amber-100">{w.text}</Link></li>)}
                </ul>
              )}
            </section>
          ))}
        </>
      )}
    </div>
  );
}
