"use client";

import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";

function Verify() {
  const token = useSearchParams().get("token") ?? "";
  const [state, setState] = useState<{ status: "working" | "ok" | "bad"; text: string }>({ status: "working", text: "Confirming your email…" });
  useEffect(() => {
    void (async () => {
      try {
        const r = await fetch("/api/league/verify", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ token }) });
        const d = await r.json().catch(() => ({}));
        setState(r.ok ? { status: "ok", text: `You're in, ${d.nickname}.` } : { status: "bad", text: d.error || "That link isn't valid." });
      } catch { setState({ status: "bad", text: "Couldn't confirm right now. Try the link again." }); }
    })();
  }, [token]);
  return (
    <main className="mx-auto max-w-md space-y-4 px-4 py-10">
      <h1 className="text-2xl font-black text-[var(--brand-ink,#06054e)]">Confirm your email</h1>
      <p role="status" className={`rounded-2xl p-5 text-sm font-bold ${state.status === "ok" ? "bg-emerald-50 text-emerald-900" : state.status === "bad" ? "bg-red-50 text-red-800" : "bg-slate-50 text-slate-600"}`}>{state.text}</p>
      {state.status === "ok" && <Link href="/league" className="inline-block rounded-xl bg-[var(--brand-frame,#06054e)] px-6 py-3 text-sm font-black text-white">Go to the league</Link>}
      {state.status === "bad" && <Link href="/league/login" className="inline-block text-sm font-black underline">Sign in to get a new link</Link>}
    </main>
  );
}

export default function VerifyPage() {
  return <Suspense fallback={null}><Verify /></Suspense>;
}
