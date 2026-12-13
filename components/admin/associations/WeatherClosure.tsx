"use client";

import { useEffect, useState } from "react";
import { REASONS, REASON_LABEL, type Reason } from "@/lib/fixtures/disruption";

interface Ground { venueName: string; scheduled: number; postponed: number }
interface Match { fixtureId: string; homeName: string; awayName: string; start: string; venueName: string; competition: string }
const input = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-[var(--brand-ink,#06054e)] focus:outline-none";
const btn = "rounded-xl px-4 py-2 text-xs font-black uppercase tracking-wide bg-[var(--brand-frame,#06054e)] text-white disabled:opacity-40";
const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Australia/Brisbane" });
const time = (iso: string) => new Date(iso).toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit", timeZone: "Australia/Brisbane" });

export default function WeatherClosure({ associationId }: { associationId: string }) {
  const base = `/api/admin/associations/${encodeURIComponent(associationId)}/weather-closures`;
  const [day, setDay] = useState(today());
  const [grounds, setGrounds] = useState<Ground[]>([]);
  const [venue, setVenue] = useState("");
  const [action, setAction] = useState<"postponed" | "cancelled" | "reinstate">("postponed");
  const [reason, setReason] = useState<Reason>("weather");
  const [note, setNote] = useState("");
  const [preview, setPreview] = useState<Match[] | null>(null);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let live = true;
    fetch(`${base}?day=${day}`).then((r) => (r.ok ? r.json() : { grounds: [] })).then((d) => { if (live) { setGrounds(d.grounds ?? []); setVenue(""); setPreview(null); } }).catch(() => undefined);
    return () => { live = false; };
  }, [base, day]);

  async function run(dryRun: boolean) {
    setBusy(true); setMsg(null);
    const res = await fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ day, venueName: venue || undefined, action, reason: action === "reinstate" ? undefined : reason, note: note || undefined, dryRun }) });
    const d = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setMsg({ ok: false, text: d.error ?? "Could not do that" }); return; }
    if (dryRun) { setPreview(d.matches ?? []); if (!(d.matches ?? []).length) setMsg({ ok: false, text: "No matches fit that day, ground and choice." }); return; }
    setPreview(null);
    setMsg({ ok: true, text: `${d.changed} match${d.changed === 1 ? "" : "es"} ${action === "reinstate" ? "put back on" : action}. ${d.told} people told.` });
    fetch(`${base}?day=${day}`).then((r) => r.json()).then((x) => setGrounds(x.grounds ?? [])).catch(() => undefined);
  }

  return (
    <div className="grid max-w-3xl gap-4">
      <section className="grid gap-3 rounded-2xl border-2 border-slate-200 bg-white p-5">
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-black text-[var(--brand-ink,#06054e)]">Day
            <input type="date" className={input} value={day} onChange={(e) => setDay(e.target.value)} />
          </label>
          <label className="grid gap-1 text-sm font-black text-[var(--brand-ink,#06054e)]">Ground
            <select className={input} value={venue} onChange={(e) => { setVenue(e.target.value); setPreview(null); }}>
              <option value="">All grounds</option>
              {grounds.map((g) => <option key={g.venueName} value={g.venueName}>{g.venueName} ({g.scheduled} to play{g.postponed ? `, ${g.postponed} postponed` : ""})</option>)}
            </select>
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="grid gap-1 text-sm font-black text-[var(--brand-ink,#06054e)]">What to do
            <select className={input} value={action} onChange={(e) => { setAction(e.target.value as typeof action); setPreview(null); }}>
              <option value="postponed">Postpone the matches</option>
              <option value="cancelled">Cancel the matches</option>
              <option value="reinstate">Put postponed matches back on</option>
            </select>
          </label>
          {action !== "reinstate" && (
            <label className="grid gap-1 text-sm font-black text-[var(--brand-ink,#06054e)]">Reason
              <select className={input} value={reason} onChange={(e) => setReason(e.target.value as Reason)}>{REASONS.map((r) => <option key={r} value={r}>{REASON_LABEL[r]}</option>)}</select>
            </label>
          )}
        </div>
        <label className="grid gap-1 text-sm font-black text-[var(--brand-ink,#06054e)]">Message to add (optional)
          <input className={input} maxLength={300} placeholder="e.g. Check the club page at 7am for the new time" value={note} onChange={(e) => setNote(e.target.value)} />
        </label>
        <div><button className={btn} disabled={busy} onClick={() => run(true)}>See which matches this covers</button></div>
      </section>
      {msg && <p role="status" className={`rounded-xl p-3 text-sm font-bold ${msg.ok ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700"}`}>{msg.text}</p>}
      {preview && preview.length > 0 && (
        <section className="grid gap-3 rounded-2xl border-2 border-amber-300 bg-amber-50 p-5">
          <p className="font-black text-[var(--brand-ink,#06054e)]">{preview.length} match{preview.length === 1 ? "" : "es"} will be {action === "reinstate" ? "put back on" : action === "cancelled" ? "cancelled" : "postponed"}. Players, parents of juniors, appointed umpires and followers will be told.</p>
          <ul className="grid gap-1 text-sm font-semibold text-slate-700">
            {preview.map((m) => <li key={m.fixtureId}>{time(m.start)} · {m.homeName} v {m.awayName} · {m.venueName || "venue not set"}{m.competition ? ` · ${m.competition}` : ""}</li>)}
          </ul>
          <div><button className={btn} disabled={busy} onClick={() => run(false)}>Confirm and tell everyone</button></div>
        </section>
      )}
    </div>
  );
}
