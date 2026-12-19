"use client";

import Link from "next/link";
import { useState } from "react";

const inputCls = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-teal-400";
const labelCls = "mb-1 block text-xs font-black uppercase tracking-wide text-slate-500";

export default function LeagueLoginPage() {
  const [f, setF] = useState({ email: "", password: "" });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [unverified, setUnverified] = useState(false);
  const [note, setNote] = useState("");

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true); setError(""); setNote(""); setUnverified(false);
    try {
      const r = await fetch("/api/league/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(f) });
      const d = await r.json().catch(() => ({}));
      if (!r.ok) { setUnverified(d.unverified === true); throw new Error(d.error || "Couldn't sign you in"); }
      window.location.href = "/league";
    } catch (err) { setError(err instanceof Error ? err.message : "Couldn't sign you in"); setBusy(false); }
  };
  const resend = async () => {
    await fetch("/api/league/resend", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ email: f.email }) });
    setNote("If that address has an unconfirmed account, a new link is on its way.");
  };

  return (
    <main className="mx-auto max-w-md space-y-6 px-4 py-10">
      <h1 className="text-2xl font-black text-[var(--brand-ink,#06054e)]">Sign in to the fantasy league</h1>
      <form onSubmit={submit} className="space-y-4 rounded-2xl border-2 border-slate-100 bg-white p-6">
        <div><label className={labelCls} htmlFor="fl-email">Email</label><input id="fl-email" type="email" autoComplete="email" required className={inputCls} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
        <div><label className={labelCls} htmlFor="fl-pw">Password</label><input id="fl-pw" type="password" autoComplete="current-password" required className={inputCls} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} /></div>
        {error && <p role="alert" className="text-sm font-bold text-red-700">{error}</p>}
        {unverified && <button type="button" onClick={resend} className="text-sm font-black underline">Send me a new confirmation link</button>}
        {note && <p role="status" className="text-sm font-bold text-emerald-800">{note}</p>}
        <button type="submit" disabled={busy} className="w-full rounded-xl bg-[var(--brand-frame,#06054e)] px-6 py-3 text-sm font-black text-white disabled:opacity-50">{busy ? "Signing in…" : "Sign in"}</button>
        <p className="text-xs font-semibold text-slate-500">New here? <Link href="/league/join" className="font-black underline">Join free</Link>.</p>
      </form>
    </main>
  );
}
