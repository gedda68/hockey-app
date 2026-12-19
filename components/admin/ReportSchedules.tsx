"use client";

// Reports emailed on a schedule: pick a report, weekly or monthly, and who gets the private link.
import { askConfirm } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { splitEmails } from "@/lib/insights/schedule";

interface Sched { scheduleId: string; kind: string; label: string; frequency: "weekly" | "monthly"; recipients: string[]; linkDays: number; lastSentAt?: string }

const when = (s?: string) => (s ? new Date(s).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "Not sent yet");

export default function ReportSchedules({ base }: { base: string }) {
  const [rows, setRows] = useState<Sched[]>([]);
  const [denied, setDenied] = useState(false);
  const [kinds, setKinds] = useState<{ kind: string; label: string }[]>([]);
  const [kind, setKind] = useState("");
  const [frequency, setFrequency] = useState<"weekly" | "monthly">("monthly");
  const [emails, setEmails] = useState("");
  const [days, setDays] = useState(14);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await fetch(`${base}/schedules`, { credentials: "include" }).catch(() => null);
    if (!r || r.status === 403) { setDenied(true); return; }
    if (r.ok) { const j = await r.json(); setRows(j.schedules); setKinds(j.kinds ?? []); }
  }, [base]);
  useEffect(() => { void (async () => { await load(); })(); }, [load]);

  async function add() {
    setBusy(true);
    try {
      const r = await fetch(`${base}/schedules`, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: kind || kinds[0]?.kind, frequency, recipients: splitEmails(emails), linkDays: days }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Couldn't save the schedule");
      toast.success("Scheduled. The first email goes out with the next " + (frequency === "weekly" ? "Monday" : "1st of the month") + ".");
      setEmails("");
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't save the schedule"); }
    finally { setBusy(false); }
  }

  async function remove(s: Sched) {
    if (!(await askConfirm(`Stop emailing "${s.label}"?`))) return;
    const r = await fetch(`${base}/schedules?scheduleId=${encodeURIComponent(s.scheduleId)}`, { method: "DELETE", credentials: "include" });
    if (r.ok) { toast.success("Removed"); await load(); } else toast.error("Couldn't remove it");
  }

  if (denied) return null;
  const input = "mt-1 block w-full rounded-lg border-2 border-slate-200 px-3 py-2 text-sm";
  return (
    <section className="rounded-2xl border-2 border-slate-100 bg-white p-4">
      <h3 className="font-black text-slate-800">Email a report on a schedule</h3>
      <p className="mb-3 text-xs text-slate-500">A fresh copy is saved each time and a private view-only link is emailed. It expires, and only reports of totals can be sent this way; anything that lists people stays inside the system. Weekly goes out on Monday and monthly on the 1st, Brisbane time.</p>
      <div className="grid gap-3 sm:grid-cols-3">
        <label className="text-xs font-bold text-slate-600">Report
          <select value={kind || kinds[0]?.kind || ""} onChange={(e) => setKind(e.target.value)} className={input}>{kinds.map((k) => <option key={k.kind} value={k.kind}>{k.label}</option>)}</select>
        </label>
        <label className="text-xs font-bold text-slate-600">How often
          <select value={frequency} onChange={(e) => setFrequency(e.target.value as "weekly" | "monthly")} className={input}><option value="monthly">Monthly</option><option value="weekly">Weekly</option></select>
        </label>
        <label className="text-xs font-bold text-slate-600">Link works for
          <select value={days} onChange={(e) => setDays(Number(e.target.value))} className={input}>{[7, 14, 30, 60, 90].map((d) => <option key={d} value={d}>{d} days</option>)}</select>
        </label>
      </div>
      <label className="mt-3 block text-xs font-bold text-slate-600">Who gets it (email addresses, up to 10)
        <textarea value={emails} onChange={(e) => setEmails(e.target.value)} rows={2} placeholder="treasurer@club.org, president@club.org" className={input} />
      </label>
      <button type="button" disabled={busy || !kinds.length || !splitEmails(emails).length} onClick={add} className="mt-3 rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2 text-sm font-black text-white disabled:opacity-50">{busy ? "Saving…" : "Schedule it"}</button>

      {rows.length > 0 && (
        <ul className="mt-4 divide-y divide-slate-100">
          {rows.map((s) => (
            <li key={s.scheduleId} className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm">
              <div>
                <p className="font-bold text-slate-800">{s.label} · {s.frequency === "weekly" ? "every Monday" : "on the 1st"}</p>
                <p className="text-xs text-slate-600">To {s.recipients.join(", ")} · last sent {when(s.lastSentAt)}</p>
              </div>
              <button type="button" onClick={() => remove(s)} className="rounded-lg border-2 border-red-200 px-3 py-1 text-xs font-black text-red-700">Remove</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
