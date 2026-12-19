"use client";

import Link from "next/link";
import { useState } from "react";
import { MIN_AGE, signupProblem } from "@/lib/fan/rules";

const inputCls = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-teal-400";
const labelCls = "mb-1 block text-xs font-black uppercase tracking-wide text-slate-500";

export default function JoinPage() {
  const [f, setF] = useState({ email: "", nickname: "", password: "", ageConfirmed: false });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const problem = signupProblem(f);
    if (problem) { setError(problem); return; }
    setBusy(true); setError("");
    try {
      const r = await fetch("/api/league/signup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(d.error || "Couldn't sign you up");
      setDone(d.message || "Check your email.");
    } catch (err) { setError(err instanceof Error ? err.message : "Couldn't sign you up"); } finally { setBusy(false); }
  };

  return (
    <main className="mx-auto max-w-md space-y-6 px-4 py-10">
      <h1 className="text-2xl font-black text-[var(--brand-ink,#06054e)]">Join the fantasy league</h1>
      {done ? (
        <p role="status" className="rounded-2xl bg-emerald-50 p-5 text-sm font-bold text-emerald-900">{done} It can take a minute to arrive. Look in your junk folder too.</p>
      ) : (
        <form onSubmit={submit} className="space-y-4 rounded-2xl border-2 border-slate-100 bg-white p-6" noValidate>
          <div><label className={labelCls} htmlFor="fl-email">Email</label><input id="fl-email" type="email" autoComplete="email" className={inputCls} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
          <div><label className={labelCls} htmlFor="fl-nick">Nickname (shown on leaderboards)</label><input id="fl-nick" autoComplete="nickname" maxLength={20} className={inputCls} value={f.nickname} onChange={(e) => setF({ ...f, nickname: e.target.value })} /></div>
          <div><label className={labelCls} htmlFor="fl-pw">Password (10 or more characters)</label><input id="fl-pw" type="password" autoComplete="new-password" className={inputCls} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></div>
          <label className="flex items-start gap-2 text-sm font-semibold text-slate-700">
            <input type="checkbox" className="mt-1" checked={f.ageConfirmed} onChange={(e) => setF({ ...f, ageConfirmed: e.target.checked })} />
            <span>I am {MIN_AGE} or older.</span>
          </label>
          {error && <p role="alert" className="text-sm font-bold text-red-700">{error}</p>}
          <button type="submit" disabled={busy} className="w-full rounded-xl bg-[var(--brand-frame,#06054e)] px-6 py-3 text-sm font-black text-white disabled:opacity-50">{busy ? "Joining…" : "Join free"}</button>
          <p className="text-xs font-semibold text-slate-500">We keep only your email, nickname and password, and never show anything but your nickname. Already joined? <Link href="/league/login" className="font-black underline">Sign in</Link>.</p>
        </form>
      )}
    </main>
  );
}
