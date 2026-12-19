"use client";

// The fantasy league's front door. Anyone, anywhere, can join free with an email and a nickname.

import Link from "next/link";
import { useEffect, useState } from "react";
import { MIN_AGE } from "@/lib/fan/rules";

export default function LeaguePage() {
  const [fan, setFan] = useState<{ nickname: string } | null | undefined>(undefined);
  useEffect(() => {
    void (async () => {
      const r = await fetch("/api/league/me", { cache: "no-store" }).catch(() => null);
      const d = r ? await r.json().catch(() => ({})) : {};
      setFan(d.fan ?? null);
    })();
  }, []);

  const signOut = async () => { await fetch("/api/league/logout", { method: "POST" }); setFan(null); };

  return (
    <main className="mx-auto max-w-3xl space-y-8 px-4 py-10">
      <header className="space-y-3">
        <p className="text-xs font-black uppercase tracking-widest text-[var(--brand-accent,#b45309)]">Fantasy league</p>
        <h1 className="text-3xl font-black text-[var(--brand-ink,#06054e)] md:text-4xl">Tip the winners. Climb the ladder.</h1>
        <p className="text-base font-semibold text-slate-600">Free to play, open to everyone, anywhere. Pick the winners each round and see how you rank against fans from every competition. Only your nickname is ever shown.</p>
      </header>

      {fan === undefined ? null : fan ? (
        <section aria-label="Your league account" className="space-y-3 rounded-2xl border-2 border-slate-100 bg-white p-6">
          <p className="text-lg font-black text-slate-800">Welcome back, {fan.nickname}.</p>
          <p className="text-sm font-semibold text-slate-600">Tipping opens soon. We&apos;ll show every competition that has a league switched on right here.</p>
          <button type="button" onClick={signOut} className="rounded-xl border-2 border-slate-200 px-4 py-2 text-sm font-black text-slate-700">Sign out</button>
        </section>
      ) : (
        <section aria-label="Join" className="space-y-4 rounded-2xl border-2 border-slate-100 bg-white p-6">
          <div className="flex flex-wrap gap-3">
            <Link href="/league/join" className="rounded-xl bg-[var(--brand-frame,#06054e)] px-6 py-3 text-sm font-black text-white">Join free</Link>
            <Link href="/league/login" className="rounded-xl border-2 border-slate-200 px-6 py-3 text-sm font-black text-slate-700">Sign in</Link>
          </div>
          <p className="text-xs font-semibold text-slate-500">You need to be {MIN_AGE} or older. We keep only your email, a nickname and a password. No real name, no date of birth.</p>
        </section>
      )}

      <section aria-label="How it works" className="grid gap-4 sm:grid-cols-3">
        {[
          ["1", "Join free", "An email, a nickname and a password. Confirm your email and you're in."],
          ["2", "Pick the winners", "Each round, tip the result of every game in the competitions you follow."],
          ["3", "Climb the ladder", "Points for each correct tip, with a bonus for the exact score."],
        ].map(([n, t, d]) => (
          <div key={n} className="rounded-2xl bg-slate-50 p-5">
            <p className="text-2xl font-black text-[var(--brand-frame,#06054e)]">{n}</p>
            <p className="mt-1 font-black text-slate-800">{t}</p>
            <p className="mt-1 text-sm font-semibold text-slate-600">{d}</p>
          </div>
        ))}
      </section>
    </main>
  );
}
