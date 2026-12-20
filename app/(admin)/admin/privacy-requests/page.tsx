// app/(admin)/admin/privacy-requests/page.tsx
// The queue of privacy requests: copies of data, corrections, erasure, restrictions and objections. Each has a
// 30-day clock. Erasure is prepared by one administrator and approved by a different association or platform one.

"use client";

import { askConfirm } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";
import { useAuth } from "@/lib/auth/AuthContext";
import { APPROVER_ROLES, CHANNELS, GROUNDS, IDENTITY_METHODS, RELATIONS, TYPES, TYPE_LABEL, type Ground, type RequestType } from "@/lib/privacy/rules";

interface PlanLine { collection: string; label: string; count: number; action: string; reason?: string }
interface Plan { lines: PlanLine[]; blockers: string[]; reviews: string[] }
interface Row {
  requestId: string; type: RequestType; status: string; subjectMemberId: string; subjectName?: string; requesterRelation: string; channel: string;
  details?: string; receivedAt: string; dueAt: string; identityVerified?: boolean; extended?: boolean; preparedBy?: string; plan?: Plan; liftedAt?: string;
  clock: { state: string; days: number }; steps?: { action: string; byName?: string; at: string; note?: string }[]; refusal?: { reason: string };
}
interface Cand { memberId: string; name: string; lastPeriodEnd: string; blockers: string[]; openRequest: boolean }

const input = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-[var(--brand-ink,#06054e)] focus:outline-none";
const btn = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide";
const day = (s?: string) => (s ? new Date(s).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "");
const CLOCK: Record<string, string> = { overdue: "bg-red-100 text-red-700", due_soon: "bg-amber-100 text-amber-800", on_track: "bg-emerald-100 text-emerald-800", closed: "bg-slate-100 text-slate-600" };
const label = (s: string) => s.replace(/_/g, " ");

export default function PrivacyRequestsPage() {
  const { user } = useAuth();
  const canApprove = !!user && (APPROVER_ROLES as readonly string[]).includes(user.role);
  const [scope, setScope] = useState<"open" | "closed">("open");
  const [rows, setRows] = useState<Row[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [cands, setCands] = useState<Cand[]>([]);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [error, setError] = useState("");
  const [info, setInfo] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [detail, setDetail] = useState<Row | null>(null);
  const [f, setF] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    const res = await fetch(`/api/admin/privacy-requests?status=${scope}`);
    const d = await res.json().catch(() => ({}));
    setLoaded(true);
    if (!res.ok) { setError(d.error ?? "Failed to load"); return; }
    setRows(d.requests);
  }, [scope]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    if (!canApprove) return;
    fetch("/api/admin/privacy-retention").then((r) => r.json()).then((d) => setCands(d.candidates ?? [])).catch(() => undefined);
  }, [canApprove]);

  async function show(id: string) {
    if (open === id) { setOpen(null); setDetail(null); return; }
    setOpen(id); setDetail(null); setF({});
    const res = await fetch(`/api/admin/privacy-requests/${id}`);
    const d = await res.json().catch(() => ({}));
    if (res.ok) setDetail(d.request);
  }

  async function act(id: string, action: string, extra: Record<string, unknown> = {}) {
    setError(""); setInfo("");
    const res = await fetch(`/api/admin/privacy-requests/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, ...extra }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setError([d.error, ...(d.blockers ?? [])].filter(Boolean).join(" ")); return; }
    setInfo("Saved."); setOpen(null); setDetail(null); load();
  }

  async function logRequest(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault(); setError(""); setInfo("");
    const fd = new FormData(e.currentTarget);
    const body = Object.fromEntries([...fd.entries()].map(([k, v]) => [k, String(v)]).filter(([, v]) => v));
    const res = await fetch("/api/admin/privacy-requests", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setError(d.error ?? "Failed"); return; }
    (e.target as HTMLFormElement).reset(); setInfo("Logged. The 30 days run from the date it was received."); load();
  }

  async function startRetention() {
    setError(""); setInfo("");
    const res = await fetch("/api/admin/privacy-retention", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ memberIds: [...picked] }) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setError(d.error ?? "Failed"); return; }
    setInfo(`Started ${d.created.length} erasure request(s)${d.skipped.length ? `, skipped ${d.skipped.length}` : ""}.`); setPicked(new Set()); load();
    fetch("/api/admin/privacy-retention").then((r) => r.json()).then((x) => setCands(x.candidates ?? []));
  }

  const set = (k: string, v: string) => setF((x) => ({ ...x, [k]: v }));

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-8">
      <PageHeader eyebrow="Privacy" title="Privacy requests" subtitle="Answer within 30 days, free of charge. Check who is asking first. Say why if a request can't be met in full." />
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{error}</p>}
      {info && <p role="status" className="rounded-xl bg-emerald-50 px-4 py-3 text-sm font-bold text-emerald-800">{info}</p>}

      <form onSubmit={logRequest} className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-5">
        <h2 className="text-sm font-black uppercase tracking-wide text-slate-700">Log a request that arrived another way</h2>
        <div className="grid gap-3 md:grid-cols-4">
          <label className="text-xs font-bold text-slate-600">Member ID<input name="subjectMemberId" required className={input} /></label>
          <label className="text-xs font-bold text-slate-600">What they ask for
            <select name="type" required className={input}>{TYPES.map((t) => <option key={t} value={t}>{TYPE_LABEL[t]}</option>)}</select></label>
          <label className="text-xs font-bold text-slate-600">Received by
            <select name="channel" className={input} defaultValue="email">{CHANNELS.filter((c) => c !== "portal" && c !== "retention").map((c) => <option key={c} value={c}>{label(c)}</option>)}</select></label>
          <label className="text-xs font-bold text-slate-600">Date received<input type="date" name="receivedAt" className={input} /></label>
          <label className="text-xs font-bold text-slate-600">Asked by
            <select name="requesterRelation" className={input} defaultValue="self">{RELATIONS.map((r) => <option key={r} value={r}>{label(r)}</option>)}</select></label>
          <label className="text-xs font-bold text-slate-600 md:col-span-3">Details (what is wrong and what it should say, or why use should pause)<input name="details" className={input} /></label>
        </div>
        <button className={`${btn} bg-[var(--brand-frame,#06054e)] text-white`}>Log request</button>
      </form>

      <div className="flex gap-2">
        {(["open", "closed"] as const).map((s) => <button key={s} onClick={() => setScope(s)} className={`${btn} ${scope === s ? "bg-[var(--brand-frame,#06054e)] text-white" : "bg-slate-100 text-slate-700"}`}>{s}</button>)}
      </div>

      <div className="space-y-3">
        {!loaded ? <p role="status" className="text-sm font-semibold text-slate-500">Loading…</p> : rows.length === 0 && <p className="text-sm font-semibold text-slate-500">No {scope} requests.</p>}
        {rows.map((r) => (
          <div key={r.requestId} className="rounded-2xl border-2 border-slate-200 bg-white p-4">
            <button className="flex w-full flex-wrap items-center justify-between gap-2 text-left" onClick={() => show(r.requestId)}>
              <span className="font-black text-slate-800">{TYPE_LABEL[r.type]} · {r.subjectName ?? r.subjectMemberId}</span>
              <span className="flex gap-2">
                <span className="rounded-full bg-slate-100 px-3 py-1 text-xs font-black text-slate-700">{label(r.status)}</span>
                <span className={`rounded-full px-3 py-1 text-xs font-black ${CLOCK[r.clock.state]}`}>{r.clock.state === "closed" ? "closed" : r.clock.days < 0 ? `${-r.clock.days} days overdue` : `${r.clock.days} days left`}</span>
              </span>
            </button>
            <p className="text-xs font-semibold text-slate-500">Received {day(r.receivedAt)} by {label(r.channel)} · from {label(r.requesterRelation)} · due {day(r.dueAt)}{r.identityVerified ? " · identity confirmed" : " · identity not yet confirmed"}</p>
            {open === r.requestId && detail && (
              <div className="mt-3 space-y-3 border-t border-slate-100 pt-3 text-sm">
                {detail.details && <p className="text-slate-700">“{detail.details}”</p>}
                {detail.plan && (
                  <div className="rounded-xl bg-slate-50 p-3">
                    <p className="text-xs font-black uppercase text-slate-600">What erasure will do</p>
                    <ul className="mt-1 space-y-0.5 text-xs text-slate-700">{detail.plan.lines.map((l) => <li key={l.collection}><strong>{l.action}</strong> · {l.label} ({l.count}){l.reason ? ` · kept because: ${l.reason}` : ""}</li>)}</ul>
                    {detail.plan.reviews.length > 0 && <p className="mt-2 text-xs font-bold text-amber-800">Check by hand: {detail.plan.reviews.join(" ")}</p>}
                  </div>
                )}
                {!!detail.steps?.length && <ul className="space-y-0.5 text-xs text-slate-500">{detail.steps.map((s, i) => <li key={i}>{label(s.action)} · {s.byName ?? "system"} · {day(s.at)}{s.note ? ` · ${s.note}` : ""}</li>)}</ul>}

                {scope === "open" && (
                  <div className="space-y-3">
                    {!detail.identityVerified && (
                      <div className="flex flex-wrap items-end gap-2">
                        <select className={`${input} max-w-[12rem]`} value={f.method ?? ""} onChange={(e) => set("method", e.target.value)}><option value="">How checked…</option>{IDENTITY_METHODS.map((m) => <option key={m} value={m}>{label(m)}</option>)}</select>
                        <input className={`${input} max-w-sm`} placeholder="What you checked (no ID numbers)" value={f.idnote ?? ""} onChange={(e) => set("idnote", e.target.value)} />
                        <button className={`${btn} bg-emerald-100 text-emerald-800`} onClick={() => act(r.requestId, "verify_identity", { method: f.method, note: f.idnote })}>Confirm identity</button>
                      </div>
                    )}
                    {detail.identityVerified && detail.type === "access" && <button className={`${btn} bg-[var(--brand-frame,#06054e)] text-white`} onClick={() => window.location.assign(`/api/admin/privacy-requests/${r.requestId}/export`)}>Download their information</button>}
                    {detail.type === "restriction" && detail.status === "completed" && !detail.liftedAt && (
                      <>
                        <input className={input} placeholder="Why is the restriction being lifted? The person is told." value={f.lift ?? ""} onChange={(e) => setF({ ...f, lift: e.target.value })} />
                        <button className={`${btn} bg-emerald-100 text-emerald-800`} onClick={() => act(r.requestId, "lift_restriction", { note: f.lift })}>Lift restriction</button>
                      </>
                    )}
                    {detail.identityVerified && detail.type === "erasure" && detail.status === "in_progress" && <button className={`${btn} bg-amber-100 text-amber-900`} onClick={() => act(r.requestId, "prepare_erasure")}>Prepare erasure for a second administrator</button>}
                    {detail.type === "erasure" && detail.status === "awaiting_approval" && canApprove && <button className={`${btn} bg-red-100 text-red-800`} onClick={async () => { if ((await askConfirm("This permanently erases or de-identifies the person's information. Continue?"))) act(r.requestId, "approve_erasure", { note: f.apnote }); }}>Approve and erase</button>}
                    {detail.identityVerified && detail.type !== "erasure" && (
                      <div className="flex flex-wrap items-end gap-2">
                        <input className={`${input} max-w-md`} placeholder="What was done" value={f.done ?? ""} onChange={(e) => set("done", e.target.value)} />
                        <button className={`${btn} bg-emerald-100 text-emerald-800`} onClick={() => act(r.requestId, "complete", { note: f.done })}>Mark done</button>
                      </div>
                    )}
                    {!detail.extended && (
                      <div className="flex flex-wrap items-end gap-2">
                        <input className={`${input} max-w-md`} placeholder="Why more time is needed (the person is told)" value={f.ext ?? ""} onChange={(e) => set("ext", e.target.value)} />
                        <button className={`${btn} bg-slate-100 text-slate-800`} onClick={() => act(r.requestId, "extend", { reason: f.ext })}>Extend by 30 days</button>
                      </div>
                    )}
                    <div className="flex flex-wrap items-end gap-2">
                      <select className={`${input} max-w-[16rem]`} value={f.ground ?? ""} onChange={(e) => set("ground", e.target.value)}><option value="">Ground for refusing…</option>{(Object.keys(GROUNDS) as Ground[]).map((g) => <option key={g} value={g}>{GROUNDS[g].slice(0, 70)}</option>)}</select>
                      <input className={`${input} max-w-md`} placeholder="Explain in plain words (the person receives this)" value={f.why ?? ""} onChange={(e) => set("why", e.target.value)} />
                      <button className={`${btn} bg-red-100 text-red-800`} onClick={() => act(r.requestId, "refuse", { ground: f.ground, reason: f.why })}>Refuse</button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        ))}
      </div>

      {canApprove && (
        <section className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-5">
          <h2 className="text-sm font-black uppercase tracking-wide text-slate-700">Retention review</h2>
          <p className="text-sm text-slate-600">Members whose membership ended more than 7 years ago. Starting a request here does not erase anything: it follows the same plan and second-administrator approval as any other.</p>
          {cands.length === 0 ? <p className="text-sm font-semibold text-slate-500">Nobody is due for review.</p> : (
            <>
              <ul className="space-y-1 text-sm">
                {cands.slice(0, 100).map((c) => (
                  <li key={c.memberId} className="flex items-center gap-2">
                    <input type="checkbox" disabled={c.openRequest} checked={picked.has(c.memberId)} onChange={() => setPicked((p) => { const n = new Set(p); if (n.has(c.memberId)) n.delete(c.memberId); else n.add(c.memberId); return n; })} />
                    <span className="font-bold text-slate-800">{c.name}</span>
                    <span className="text-xs text-slate-500">ended {c.lastPeriodEnd}{c.openRequest ? " · request open" : ""}{c.blockers.length ? ` · ${c.blockers.length} thing(s) to resolve first` : ""}</span>
                  </li>
                ))}
              </ul>
              <button disabled={!picked.size} onClick={startRetention} className={`${btn} bg-[var(--brand-frame,#06054e)] text-white disabled:opacity-40`}>Start erasure requests ({picked.size})</button>
            </>
          )}
        </section>
      )}
    </div>
  );
}
