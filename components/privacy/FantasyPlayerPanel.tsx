"use client";
import { useEffect, useState } from "react";

/** Adults choose whether fans can pick them in fantasy league squads. Off by default. */
export default function FantasyPlayerPanel() {
  const [state, setState] = useState<{ listed: boolean; available: boolean } | null>(null);
  const [msg, setMsg] = useState("");
  useEffect(() => { fetch("/api/member/fantasy-player").then((r) => (r.ok ? r.json() : null)).then((d) => d && setState(d)).catch(() => {}); }, []);
  if (!state || !state.available) return null;
  async function set(listed: boolean) {
    setMsg("");
    const res = await fetch("/api/member/fantasy-player", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ listed }) });
    const d = await res.json().catch(() => ({}));
    if (res.ok) setState((s) => (s ? { ...s, listed } : s)); else setMsg(d.error ?? "Could not save");
  }
  return (
    <section className="rounded-2xl border-2 border-slate-200 bg-white p-5">
      <h2 className="text-sm font-black uppercase tracking-wide text-slate-700">Be picked in fantasy league squads</h2>
      <p className="mt-1 text-sm text-slate-600">Fans playing a free fantasy league can pick adult players for their squad and score points from the goals, cards and awards you get in real games. If you switch this on, fans see your name, team and the points you have scored. They never see your contact details, birth date or membership. It is off unless you choose it, and you can switch it off at any time.</p>
      <label className="mt-3 flex items-center gap-3 text-sm font-bold text-slate-800">
        <input type="checkbox" className="h-5 w-5" checked={state.listed} onChange={(e) => set(e.target.checked)} />
        {state.listed ? "Fans can pick me" : "I am not in fantasy squads"}
      </label>
      {msg && <p role="alert" className="mt-2 text-sm font-bold text-red-700">{msg}</p>}
    </section>
  );
}
