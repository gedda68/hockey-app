"use client";
import { useEffect, useState } from "react";

/** Adults choose whether their name can be found in their own club's website search. Off by default. */
export default function SearchListingPanel() {
  const [state, setState] = useState<{ listed: boolean; available: boolean } | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => { fetch("/api/member/search-visibility").then((r) => (r.ok ? r.json() : null)).then((d) => d && setState(d)).catch(() => {}); }, []);
  if (!state || !state.available) return null;
  async function set(listed: boolean) {
    setMsg("");
    const res = await fetch("/api/member/search-visibility", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ listed }) });
    const d = await res.json().catch(() => ({}));
    if (res.ok) setState((s) => (s ? { ...s, listed } : s)); else setMsg(d.error ?? "Could not save");
  }
  return (
    <section className="rounded-2xl border-2 border-slate-200 bg-white p-5">
      <h2 className="text-sm font-black uppercase tracking-wide text-slate-700">Be found in your club&apos;s website search</h2>
      <p className="mt-1 text-sm text-slate-600">If you switch this on, people searching your club&apos;s public website can find your name. Only your name shows, never your contact details, birth date or membership. It is off unless you choose it, and you can switch it off at any time.</p>
      <label className="mt-3 flex items-center gap-3 text-sm font-bold text-slate-800">
        <input type="checkbox" className="h-5 w-5" checked={state.listed} onChange={(e) => set(e.target.checked)} />
        {state.listed ? "My name can be found" : "My name is not listed"}
      </label>
      {msg && <p role="alert" className="mt-2 text-sm font-bold text-red-700">{msg}</p>}
    </section>
  );
}
