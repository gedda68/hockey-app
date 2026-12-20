// app/(admin)/admin/exemptions/page.tsx
// Exemption requests. Players (or an administrator for them) ask to be excused, with a statement and, where the
// reason needs it, a certificate or letter. Reviewers decide with a written reason; holiday requests need a second
// reviewer. Evidence opens only through a logged viewer.

"use client";

import { useCallback, useEffect, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";
import { REASONS, REASON_RULES, MAX_FILES, type Reason } from "@/lib/exemptions/rules";

interface Evidence { evidenceId: string; name: string; mime: string; size: number }
interface Step { action: string; byName?: string; at: string; reason?: string }
interface Exemption {
  exemptionId: string; memberName: string; reasonLabel: string; reason?: Reason; statement?: string; from: string; to: string;
  status: string; ageGroup?: string; evidence?: Evidence[]; steps?: Step[]; secondAcceptance?: boolean;
}

const input = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-[var(--brand-ink,#06054e)] focus:outline-none";
const btn = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide";
const day = (s: string) => new Date(s).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" });
const STATUS_LABEL: Record<string, string> = {
  requested: "Waiting for a decision", "awaiting-second": "Needs a second acceptance", approved: "Approved", declined: "Declined",
  appealed: "Appeal lodged", "appeal-upheld": "Appeal upheld", "appeal-dismissed": "Appeal dismissed", withdrawn: "Withdrawn",
};

export default function ExemptionsPage() {
  const [rows, setRows] = useState<Exemption[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reason, setReason] = useState<Reason>("personal");
  const [files, setFiles] = useState<File[]>([]);
  const [memberId, setMemberId] = useState("");
  const [note, setNote] = useState<Record<string, string>>({});
  const rule = REASON_RULES[reason];

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/exemptions");
    const data = await res.json();
    setLoaded(true);
    if (!res.ok) { setError(data.error ?? "Failed to load"); return; }
    setRows(data.exemptions);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError("");
    const fd = new FormData(e.currentTarget);
    fd.delete("files");
    files.forEach((f) => fd.append("files", f));
    if (!memberId) fd.delete("memberId");
    const res = await fetch("/api/admin/exemptions", { method: "POST", body: fd });
    const data = await res.json();
    setBusy(false);
    if (!res.ok) { setError(data.error ?? "Failed to send"); return; }
    setFiles([]); (e.target as HTMLFormElement).reset(); setReason("personal"); load();
  }

  async function act(id: string, action: string) {
    setError("");
    const res = await fetch(`/api/admin/exemptions/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, reason: note[id] ?? "" }) });
    const data = await res.json();
    if (!res.ok) { setError(data.error ?? "Failed"); return; }
    setNote((n) => ({ ...n, [id]: "" })); load();
  }

  const needsReason = ["decline", "second-decline", "appeal", "uphold-appeal", "dismiss-appeal"];
  const actionsFor = (x: Exemption): [string, string][] => {
    switch (x.status) {
      case "requested": return [["approve", "Approve"], ["decline", "Decline"], ["withdraw", "Withdraw"]];
      case "awaiting-second": return [["second-accept", "Accept"], ["second-decline", "Decline"], ["withdraw", "Withdraw"]];
      case "declined": return [["appeal", "Appeal"]];
      case "appealed": return [["uphold-appeal", "Uphold appeal"], ["dismiss-appeal", "Dismiss appeal"], ["withdraw", "Withdraw"]];
      default: return [];
    }
  };

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-8">
      <PageHeader title="Exemption requests" subtitle="Ask to be excused from trials or selection. Evidence is private to the reviewers." eyebrow="Selection" />
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{error}</p>}

      <form onSubmit={submit} className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-5">
        <h2 className="text-sm font-black uppercase tracking-wide text-slate-700">New request</h2>
        <div className="grid gap-3 md:grid-cols-2">
          <label className="text-xs font-bold text-slate-600">Reason
            <select name="reason" value={reason} onChange={(e) => setReason(e.target.value as Reason)} className={input}>
              {REASONS.map((r) => <option key={r} value={r}>{REASON_RULES[r].label}</option>)}
            </select>
          </label>
          <label className="text-xs font-bold text-slate-600">Member ID <span className="font-normal">(leave blank for yourself)</span>
            <input name="memberId" value={memberId} onChange={(e) => setMemberId(e.target.value)} className={input} />
          </label>
          <label className="text-xs font-bold text-slate-600">From<input type="date" name="from" required className={input} /></label>
          <label className="text-xs font-bold text-slate-600">To<input type="date" name="to" required className={input} /></label>
        </div>
        <label className="block text-xs font-bold text-slate-600">Statement
          <textarea name="statement" required minLength={10} rows={3} className={input} placeholder="Explain what you can't attend and why" />
        </label>
        <div className="text-xs font-bold text-slate-600">
          Evidence: {rule.evidenceHint} {rule.evidenceRequired ? <span className="text-red-600">(required, image or PDF)</span> : <span className="font-normal">(not required)</span>}
          <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple className={input}
            onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, MAX_FILES))} />
          {rule.secondAcceptance && <p className="mt-1 font-normal text-amber-700">Holiday requests need a second reviewer to accept as well.</p>}
        </div>
        <button disabled={busy} className={`${btn} bg-[var(--brand-frame,#06054e)] text-white disabled:opacity-50`}>{busy ? "Sending…" : "Send request"}</button>
      </form>

      <div className="space-y-3">
        {!loaded ? <p role="status" className="text-sm font-semibold text-slate-500">Loading…</p> : rows.length === 0 && <p className="text-sm font-semibold text-slate-500">No exemption requests yet.</p>}
        {rows.map((x) => (
          <div key={x.exemptionId} className="rounded-2xl border-2 border-slate-200 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-black text-slate-800">{x.memberName} · {x.reasonLabel}{x.ageGroup ? ` · ${x.ageGroup}` : ""}</p>
              <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black text-slate-700">{STATUS_LABEL[x.status] ?? x.status}</span>
            </div>
            <p className="text-xs font-semibold text-slate-500">{day(x.from)} to {day(x.to)}</p>
            {x.statement && <p className="mt-2 text-sm text-slate-700">{x.statement}</p>}
            {!!x.evidence?.length && (
              <p className="mt-2 text-xs font-bold text-slate-600">Evidence: {x.evidence.map((ev) => (
                <a key={ev.evidenceId} className="mr-3 underline" target="_blank" rel="noreferrer" href={`/api/admin/exemptions/${x.exemptionId}/evidence/${ev.evidenceId}`}>{ev.name}</a>
              ))}<span className="font-normal">(each view by a reviewer is logged)</span></p>
            )}
            {!!x.steps?.length && (
              <ul className="mt-2 space-y-0.5 text-xs text-slate-500">
                {x.steps.map((s, i) => <li key={i}>{s.action} · {s.byName ?? "—"} · {day(s.at)}{s.reason ? ` · “${s.reason}”` : ""}</li>)}
              </ul>
            )}
            {actionsFor(x).length > 0 && (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <input className={`${input} max-w-xs`} placeholder="Written reason (needed to decline or appeal)" value={note[x.exemptionId] ?? ""} onChange={(e) => setNote((n) => ({ ...n, [x.exemptionId]: e.target.value }))} />
                {actionsFor(x).map(([a, label]) => (
                  <button key={a} onClick={() => act(x.exemptionId, a)} className={`${btn} ${needsReason.includes(a) ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>{label}</button>
                ))}
              </div>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
