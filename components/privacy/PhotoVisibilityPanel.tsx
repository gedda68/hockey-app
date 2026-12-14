"use client";
import { useEffect, useState } from "react";

/** Adults choose whether their profile photo may show on public team and player pages. Off by default; initials show instead. */
export default function PhotoVisibilityPanel() {
  const [state, setState] = useState<{ shown: boolean; available: boolean } | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => { fetch("/api/member/photo-visibility").then((r) => (r.ok ? r.json() : null)).then((d) => d && setState(d)).catch(() => {}); }, []);
  if (!state || !state.available) return null;
  async function set(shown: boolean) {
    setMsg("");
    const res = await fetch("/api/member/photo-visibility", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ shown }) });
    const d = await res.json().catch(() => ({}));
    if (res.ok) setState((s) => (s ? { ...s, shown } : s)); else setMsg(d.error ?? "Could not save");
  }
  return (
    <section className="rounded-2xl border-2 border-slate-200 bg-white p-5">
      <h2 className="text-sm font-black uppercase tracking-wide text-slate-700">Show my photo on team pages</h2>
      <p className="mt-1 text-sm text-slate-600">If you switch this on, your profile photo can appear next to your name when you are selected in a team that is published on the public website. If it is off, your initials show instead. You can switch it off at any time.</p>
      <label className="mt-3 flex items-center gap-3 text-sm font-bold text-slate-800">
        <input type="checkbox" className="h-5 w-5" checked={state.shown} onChange={(e) => set(e.target.checked)} />
        {state.shown ? "My photo can be shown" : "Show my initials, not my photo"}
      </label>
      {msg && <p role="alert" className="mt-2 text-sm font-bold text-red-700">{msg}</p>}
    </section>
  );
}
