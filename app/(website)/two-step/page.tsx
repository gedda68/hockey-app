// app/(website)/two-step/page.tsx
// Set up, check or turn off two-step verification. Administrators are sent here until it is on.
"use client";

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { AlertCircle, CheckCircle, Copy, Loader2, ShieldCheck, Smartphone, Mail } from "lucide-react";
import { toast } from "sonner";
import { getRoleDashboard } from "@/lib/auth/roleRedirects";

interface Status { enabled: boolean; method: "app" | "email" | null; backupCodesLeft: number; required: boolean; email: string | null }

const card = "rounded-3xl bg-white p-6 shadow-xl space-y-4";
const btn = "inline-flex items-center justify-center gap-2 rounded-full bg-[var(--brand-frame,#06054e)] px-5 py-2.5 text-sm font-black text-white hover:bg-[#0a0970] disabled:opacity-50";
const btnLight = "inline-flex items-center justify-center gap-2 rounded-full bg-slate-100 px-5 py-2.5 text-sm font-bold text-slate-700 hover:bg-slate-200 disabled:opacity-50";
const input = "w-full rounded-xl border-2 border-slate-200 px-4 py-3 font-bold tracking-widest text-slate-900 outline-none focus:border-[var(--brand-ink,#06054e)]";

async function api(method: string, body?: unknown) {
  const r = await fetch("/api/account/two-step", { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Something went wrong");
  return d;
}

function TwoStep() {
  const setup = useSearchParams().get("setup") === "1";
  const [st, setSt] = useState<Status | null>(null);
  const [mode, setMode] = useState<"choose" | "app" | "email">("choose");
  const [qr, setQr] = useState<{ qr: string; secret: string } | null>(null);
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [codes, setCodes] = useState<string[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try { const r = await fetch("/api/account/two-step", { credentials: "include" }); if (r.ok) setSt(await r.json()); } catch { /* shown as loading */ }
  }, []);
  useEffect(() => { void load(); }, [load]);
  // After setting up, carry on to this person's own home screen (not a generic dashboard).
  const [home, setHome] = useState("/admin/dashboard");
  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch("/api/auth/me", { credentials: "include" });
        const u = r.ok ? (await r.json()).user : null;
        if (u) setHome(getRoleDashboard(u.role, u.clubSlug || u.clubId, u.associationId));
      } catch { /* keep the default */ }
    })();
  }, []);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true); setError(null);
    try { await fn(); } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  };

  const beginApp = () => run(async () => { const d = await api("POST", { action: "begin-app" }); setQr({ qr: d.qr, secret: d.secret }); setMode("app"); });
  const beginEmail = () => run(async () => { await api("POST", { action: "begin-email" }); setMode("email"); toast.success("We've emailed you a code."); });
  const confirm = () => run(async () => { const d = await api("POST", { action: "confirm", code }); setCodes(d.backupCodes); setCode(""); await load(); });
  const newCodes = () => run(async () => { const d = await api("POST", { action: "new-backup-codes", password }); setCodes(d.backupCodes); setPassword(""); await load(); });
  const turnOff = () => run(async () => { await api("DELETE", { password }); setPassword(""); setMode("choose"); await load(); toast.success("Two-step verification is off."); });

  const copy = async () => { try { await navigator.clipboard.writeText((codes ?? []).join("\n")); toast.success("Copied"); } catch { toast.error("Couldn't copy"); } };

  return (
    <div className="min-h-screen bg-[var(--brand-frame,#06054e)] px-4 py-10">
      <div className="mx-auto max-w-lg space-y-5">
        <div className="flex items-center gap-3 text-white">
          <ShieldCheck className="h-8 w-8 text-yellow-400" />
          <h1 className="text-2xl font-black">Two-step verification</h1>
        </div>

        {setup && !st?.enabled && !codes && (
          <div className="flex items-start gap-3 rounded-2xl bg-yellow-50 p-4 text-sm font-semibold text-yellow-900">
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" />
            Administrator logins need two-step verification. Set it up now to carry on to the admin area.
          </div>
        )}

        {!st && <div className="flex justify-center py-10"><Loader2 className="h-8 w-8 animate-spin text-yellow-400" /></div>}

        {error && <div role="alert" className="flex items-center gap-2 rounded-xl border border-red-200 bg-red-50 p-3 text-sm font-bold text-red-700"><AlertCircle className="h-4 w-4 shrink-0" />{error}</div>}

        {/* Backup codes, shown once */}
        {codes && (
          <div className={card}>
            <h2 className="flex items-center gap-2 text-lg font-black text-slate-800"><CheckCircle className="h-5 w-5 text-emerald-600" />Save your backup codes</h2>
            <p className="text-sm text-slate-600">Each code works once, if you lose your phone or can&apos;t get an email. They are shown only now. Keep them somewhere safe, not in this browser.</p>
            <ul className="grid grid-cols-2 gap-2 rounded-2xl bg-slate-50 p-4 font-mono text-sm font-bold text-slate-800">{codes.map((c) => <li key={c}>{c}</li>)}</ul>
            <div className="flex flex-wrap gap-2">
              <button className={btnLight} onClick={copy}><Copy className="h-4 w-4" />Copy</button>
              <Link href={setup ? home : "/"} className={btn} onClick={() => setCodes(null)}>I&apos;ve saved them. Continue</Link>
            </div>
          </div>
        )}

        {st && !codes && !st.enabled && mode === "choose" && (
          <div className={card}>
            <p className="text-sm text-slate-600">After your password, you&apos;ll enter a short code. Choose how you want to get it.</p>
            <button className={`${btn} w-full justify-start`} disabled={busy} onClick={beginApp}><Smartphone className="h-4 w-4" />Authenticator app (recommended)</button>
            <button className={`${btnLight} w-full justify-start`} disabled={busy || !st.email} onClick={beginEmail}><Mail className="h-4 w-4" />Email me a code each time{st.email ? ` (${st.email})` : " (no email on this login)"}</button>
          </div>
        )}

        {st && !codes && !st.enabled && mode === "app" && qr && (
          <div className={card}>
            <h2 className="text-lg font-black text-slate-800">Scan with your authenticator app</h2>
            <p className="text-sm text-slate-600">Use Google Authenticator, Microsoft Authenticator, 1Password or similar. Then enter the 6-digit code it shows.</p>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={qr.qr} alt="QR code to add this login to your authenticator app" width={220} height={220} className="mx-auto rounded-xl border border-slate-200" />
            <p className="break-all text-center font-mono text-xs text-slate-600">Can&apos;t scan? Enter this key: {qr.secret}</p>
            <label className="block text-xs font-black uppercase text-slate-600" htmlFor="code">Code from the app</label>
            <input id="code" className={input} inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" />
            <button className={btn} disabled={busy || code.trim().length < 6} onClick={confirm}>Turn on</button>
          </div>
        )}

        {st && !codes && !st.enabled && mode === "email" && (
          <div className={card}>
            <h2 className="text-lg font-black text-slate-800">Check your email</h2>
            <p className="text-sm text-slate-600">Enter the 6-digit code we sent to {st.email}.</p>
            <input className={input} inputMode="numeric" autoComplete="one-time-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="123456" aria-label="Code from your email" />
            <div className="flex gap-2">
              <button className={btn} disabled={busy || code.trim().length < 6} onClick={confirm}>Turn on</button>
              <button className={btnLight} disabled={busy} onClick={beginEmail}>Send again</button>
            </div>
          </div>
        )}

        {st && !codes && st.enabled && (
          <div className={card}>
            <p className="flex items-center gap-2 font-black text-emerald-700"><CheckCircle className="h-5 w-5" />Two-step verification is on ({st.method === "app" ? "authenticator app" : "emailed codes"}).</p>
            <p className="text-sm text-slate-600">{st.backupCodesLeft} backup code{st.backupCodesLeft === 1 ? "" : "s"} left.</p>
            <label className="block text-xs font-black uppercase text-slate-600" htmlFor="pw">Your password (to make changes)</label>
            <input id="pw" type="password" className={input} autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} />
            <div className="flex flex-wrap gap-2">
              <button className={btnLight} disabled={busy || !password} onClick={newCodes}>Get new backup codes</button>
              {!st.required && <button className={btnLight} disabled={busy || !password} onClick={turnOff}>Turn off</button>}
            </div>
            {st.required && <p className="text-xs text-slate-500">It&apos;s required for your role, so it can&apos;t be turned off. Lost your phone? Ask another administrator to reset it.</p>}
          </div>
        )}
      </div>
    </div>
  );
}

export default function TwoStepPage() {
  return <Suspense fallback={null}><TwoStep /></Suspense>;
}
