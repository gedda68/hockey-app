// app/(admin)/admin/selection-events/page.tsx
// Trials, training sessions and camps for a rep-team window, with attendance. Nominees with an approved
// exemption covering a session are shown as excused. Attendance is advice to the panel, not a gate.

"use client";

import { askText } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";
import { ATTENDANCE, KINDS, KIND_LABEL, type Attendance, type SelEvent, type Summary } from "@/lib/selection/events";

interface Win { windowId: string; title: string; status: string }
interface Nominee { nominationId: string; memberId: string; name: string }
interface Data { window: Win; canManage: boolean; events: SelEvent[]; nominees: Nominee[]; summaries: Summary[]; covered: Record<string, string> }

const input = "rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-[var(--brand-ink,#06054e)] focus:outline-none";
const btn = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide bg-[var(--brand-frame,#06054e)] text-white disabled:opacity-40";
const when = (s: string) => new Date(s).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });

export default function SelectionEventsPage() {
  const [wins, setWins] = useState<Win[]>([]);
  const [windowId, setWindowId] = useState("");
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [adding, setAdding] = useState(false);
  const [nowMs, setNowMs] = useState(0);
  const [marks, setMarks] = useState<Record<string, Attendance>>({});

  useEffect(() => {
    fetch("/api/admin/nomination-windows?category=rep-team").then((r) => r.json()).then((d) => setWins(d.windows ?? [])).catch(() => setError("Could not load windows"));
  }, []);

  const load = useCallback(async (id: string) => {
    setError("");
    const res = await fetch(`/api/admin/selection-events?windowId=${encodeURIComponent(id)}`);
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setData(null); setError(d.error ?? "Could not load"); return; }
    setNowMs(Date.parse(res.headers.get("date") ?? "") || new Date().getTime());
    setData(d);
  }, []);

  async function send(url: string, method: string, body: unknown, done: string) {
    setError(""); setInfo("");
    const res = await fetch(url, { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setError(d.error ?? "Could not save"); return false; }
    setInfo(done); if (windowId) load(windowId); return true;
  }

  async function create(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const fd = new FormData(e.currentTarget);
    const iso = (k: string) => (fd.get(k) ? new Date(String(fd.get(k))).toISOString() : "");
    const ok = await send("/api/admin/selection-events", "POST", { windowId, title: fd.get("title"), kind: fd.get("kind"), startsAt: iso("startsAt"), endsAt: iso("endsAt"), venue: fd.get("venue"), compulsory: fd.get("compulsory") === "on" }, "Scheduled. Accepted nominees have been told.");
    if (ok) setAdding(false);
  }

  const stat = (id: string) => data?.summaries.find((s) => s.nominationId === id);
  const current = (ev: SelEvent, nomId: string): Attendance | "" => marks[`${ev.eventId}:${nomId}`] ?? ev.attendance.find((a) => a.nominationId === nomId)?.status ?? (data?.covered[`${ev.eventId}:${nomId}`] ? "excused" : "");

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PageHeader title="Selection Events" subtitle="Trials, training and camps, with attendance" />
      <div className="mx-auto max-w-5xl space-y-4 px-4 py-6">
        <select className={input + " w-full"} aria-label="Nomination window" value={windowId} onChange={(e) => { setWindowId(e.target.value); setData(null); if (e.target.value) load(e.target.value); }}>
          <option value="">Choose a rep-team window…</option>
          {wins.map((w) => <option key={w.windowId} value={w.windowId}>{w.title} ({w.status})</option>)}
        </select>
        {error && <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{error}</p>}
        {info && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-700">{info}</p>}

        {data && (
          <>
            {data.canManage && <button className={btn} onClick={() => setAdding(!adding)}>{adding ? "Cancel" : "Schedule a session"}</button>}
            {adding && (
              <form onSubmit={create} className="grid gap-3 rounded-2xl bg-white p-4 shadow sm:grid-cols-2">
                <input name="title" className={input} placeholder="Title (e.g. Trial 1)" required />
                <select name="kind" className={input}>{KINDS.map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}</select>
                <label className="text-xs font-black uppercase text-slate-500">Starts<input name="startsAt" type="datetime-local" className={input + " w-full"} required /></label>
                <label className="text-xs font-black uppercase text-slate-500">Ends<input name="endsAt" type="datetime-local" className={input + " w-full"} required /></label>
                <input name="venue" className={input} placeholder="Venue" />
                <label className="flex items-center gap-2 text-sm font-bold"><input type="checkbox" name="compulsory" /> Attendance is compulsory</label>
                <button className={btn}>Save and tell nominees</button>
              </form>
            )}

            {data.events.length === 0 && <p className="text-sm font-semibold text-slate-500">No sessions scheduled.</p>}
            {data.events.map((ev) => {
              const started = Date.parse(ev.startsAt) <= nowMs;
              return (
                <div key={ev.eventId} className="rounded-2xl bg-white p-4 shadow">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-black text-slate-900">{ev.title} <span className="text-xs font-bold text-slate-500">· {KIND_LABEL[ev.kind]}{ev.compulsory ? " · compulsory" : ""}</span></p>
                      <p className="text-xs font-semibold text-slate-500">{when(ev.startsAt)}{ev.venue ? ` · ${ev.venue}` : ""}{ev.status === "cancelled" ? " · CANCELLED" : ""}</p>
                    </div>
                    {data.canManage && ev.status !== "cancelled" && (
                      <button className="text-xs font-black uppercase text-red-700" onClick={async () => { const r = (await askText("Why is it cancelled? Nominees are told.")); if (r) send(`/api/admin/selection-events/${ev.eventId}`, "PATCH", { action: "cancel", reason: r }, "Cancelled. Nominees have been told."); }}>Cancel session</button>
                    )}
                  </div>
                  {ev.status !== "cancelled" && started && (
                    <div className="mt-3 space-y-1">
                      {data.nominees.map((n) => (
                        <div key={n.nominationId} className="flex items-center justify-between gap-2 text-sm">
                          <span className="font-semibold text-slate-700">{n.name}</span>
                          <select className={input + " !py-1"} aria-label={`Attendance for ${n.name}`} value={current(ev, n.nominationId)} onChange={(e) => setMarks({ ...marks, [`${ev.eventId}:${n.nominationId}`]: e.target.value as Attendance })}>
                            <option value="">Not marked</option>
                            {ATTENDANCE.map((a) => <option key={a} value={a}>{a}</option>)}
                          </select>
                        </div>
                      ))}
                      <button className={btn} onClick={async () => {
                        const list: { nominationId: string; status: string; note: string | undefined }[] = [];
                        for (const n of data.nominees) {
                          const status = current(ev, n.nominationId);
                          if (!status) continue;
                          list.push({ nominationId: n.nominationId, status, note: status === "excused" && !data.covered[`${ev.eventId}:${n.nominationId}`] ? (await askText(`Why is ${n.name} excused? (at least 10 characters)`)) ?? "" : undefined });
                        }
                        if (list.length) send(`/api/admin/selection-events/${ev.eventId}`, "PATCH", { action: "attendance", marks: list }, "Attendance saved.");
                      }}>Save attendance</button>
                    </div>
                  )}
                  {ev.status !== "cancelled" && !started && <p className="mt-2 text-xs font-semibold text-slate-500">Attendance opens when the session starts.</p>}
                </div>
              );
            })}

            {data.nominees.length > 0 && data.events.length > 0 && (
              <div className="rounded-2xl bg-white p-4 shadow">
                <p className="mb-2 font-black text-slate-900">Attendance so far</p>
                <table className="w-full text-left text-sm">
                  <thead><tr className="text-xs uppercase text-slate-500"><th scope="col">Nominee</th><th scope="col">Attended</th><th scope="col">Excused</th><th scope="col">Missed</th><th scope="col">Compulsory missed</th></tr></thead>
                  <tbody>
                    {data.nominees.map((n) => { const s = stat(n.nominationId); return (
                      <tr key={n.nominationId} className={s?.concern ? "bg-amber-50" : ""}>
                        <td className="py-1 font-semibold">{n.name}</td><td>{s?.attended ?? 0}/{s?.held ?? 0}</td><td>{s?.excused ?? 0}</td><td>{s?.missed ?? 0}</td><td className="font-black">{s?.missedCompulsory ?? 0}</td>
                      </tr>); })}
                  </tbody>
                </table>
                <p className="mt-2 text-xs font-semibold text-slate-500">This is advice for the panel. It doesn&apos;t stop a squad being finalised.</p>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}
