// Administrator handover: ask someone to take over as an organisation's administrator, accept or decline a request,
// and tick off the things to hand back (keys, bank signatories, records).

"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2 } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import type { Handover } from "@/lib/auth/adminHandover";

interface Org { kind: "association" | "club"; id: string; name: string; forced: boolean; admins: { userId: string; name: string }[]; candidates: { userId: string; name: string; role: string }[] }
interface View { me: { userId: string; role: string }; handovers: Handover[]; orgs: Org[] }

const day = (iso?: string) => (iso ? new Date(iso.length === 10 ? iso + "T00:00:00" : iso).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Brisbane" }) : "");
const STATUS: Record<string, string> = { awaiting_acceptance: "Waiting for an answer", completed: "Done", declined: "Declined", cancelled: "Cancelled" };
const btn = "rounded-xl px-4 py-2 text-sm font-black disabled:opacity-50";

export default function AdminHandoverPage() {
  const [view, setView] = useState<View | null>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [orgKey, setOrgKey] = useState("");
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [reason, setReason] = useState("");

  const load = useCallback(async () => {
    const r = await fetch("/api/admin/accounts/handover", { credentials: "include" });
    setView(r.ok ? await r.json() : { me: { userId: "", role: "" }, handovers: [], orgs: [] });
  }, []);
  useEffect(() => { void load(); }, [load]);

  async function call(url: string, method: string, body: unknown, done: string) {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch(url, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      setMsg(r.ok ? { ok: true, text: done } : { ok: false, text: d.error ?? "That didn't work." });
      if (r.ok) { setToId(""); setReason(""); await load(); }
    } finally { setBusy(false); }
  }

  const org = view?.orgs.find((o) => `${o.kind}:${o.id}` === orgKey);
  const mine = view?.handovers.filter((h) => h.toUserId === view.me.userId && h.status === "awaiting_acceptance") ?? [];
  const rest = view?.handovers.filter((h) => !mine.includes(h)) ?? [];

  return (
    <div className="mx-auto max-w-3xl space-y-5 p-4 sm:p-6">
      <PageHeader eyebrow="Administration" title="Administrator handover" subtitle="Pass an organisation's administrator login to someone else. Access only changes once they accept, so there is never a gap." />
      {msg && <p role="status" className={`rounded-xl p-3 text-sm font-bold ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{msg.text}</p>}
      {view === null ? <div className="flex justify-center py-12"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div> : (
        <>
          {mine.map((h) => (
            <section key={h.handoverId} className="rounded-2xl border-2 border-amber-300 bg-amber-50 p-5">
              <h2 className="text-lg font-black text-[var(--brand-ink,#06054e)]">You&apos;ve been asked to take over {h.orgName}</h2>
              <p className="mt-1 text-sm font-semibold text-slate-700">{h.fromName} is handing over as administrator{h.forced ? `. This was started by ${h.startedByName}: ${h.reason}` : "."} If you accept, you can manage logins for {h.orgName} and {h.fromName} steps down to the committee. You&apos;ll be signed out and asked to sign in again.</p>
              <div className="mt-3 flex gap-2">
                <button className={`${btn} bg-[var(--brand-ink,#06054e)] text-white`} disabled={busy} onClick={() => call(`/api/admin/accounts/handover/${h.handoverId}`, "PATCH", { action: "accept" }, "You are now the administrator. Sign in again to use your new access.")}>Accept</button>
                <button className={`${btn} border-2 border-slate-300 bg-white text-slate-700`} disabled={busy} onClick={() => call(`/api/admin/accounts/handover/${h.handoverId}`, "PATCH", { action: "decline" }, "Declined. The current administrator stays.")}>Decline</button>
              </div>
            </section>
          ))}

          {view.orgs.length > 0 && (
            <section className="rounded-2xl border-2 border-slate-100 bg-white p-5 shadow-sm">
              <h2 className="text-lg font-black text-[var(--brand-ink,#06054e)]">Start a handover</h2>
              <div className="mt-3 grid gap-3">
                <label className="grid gap-1 text-sm font-bold text-slate-700">Organisation
                  <select className="rounded-xl border-2 border-slate-200 p-2" value={orgKey} onChange={(e) => { setOrgKey(e.target.value); setToId(""); const o = view.orgs.find((x) => `${x.kind}:${x.id}` === e.target.value); setFromId(o?.admins[0]?.userId ?? ""); }}>
                    <option value="">Choose…</option>
                    {view.orgs.map((o) => <option key={`${o.kind}:${o.id}`} value={`${o.kind}:${o.id}`}>{o.name} ({o.kind}){o.forced ? " — on their behalf" : ""}</option>)}
                  </select>
                </label>
                {org && org.forced && org.admins.length > 1 && (
                  <label className="grid gap-1 text-sm font-bold text-slate-700">Administrator being replaced
                    <select className="rounded-xl border-2 border-slate-200 p-2" value={fromId} onChange={(e) => setFromId(e.target.value)}>{org.admins.map((a) => <option key={a.userId} value={a.userId}>{a.name}</option>)}</select>
                  </label>
                )}
                {org && (
                  <label className="grid gap-1 text-sm font-bold text-slate-700">New administrator
                    <select className="rounded-xl border-2 border-slate-200 p-2" value={toId} onChange={(e) => setToId(e.target.value)}>
                      <option value="">Choose…</option>
                      {org.candidates.map((c) => <option key={c.userId} value={c.userId}>{c.name} ({c.role})</option>)}
                    </select>
                    {org.candidates.length === 0 && <span className="text-xs font-semibold text-slate-500">Nobody here can take over yet: they need an active login in this organisation with an email address.</span>}
                  </label>
                )}
                {org?.forced && (
                  <label className="grid gap-1 text-sm font-bold text-slate-700">Why is this being done on their behalf? (kept in the audit log)
                    <textarea className="rounded-xl border-2 border-slate-200 p-2" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} />
                  </label>
                )}
                <button className={`${btn} bg-[var(--brand-ink,#06054e)] text-white`} disabled={busy || !org || !toId || (!!org.forced && reason.trim().length < 20)}
                  onClick={() => call("/api/admin/accounts/handover", "POST", { orgKind: org!.kind, orgId: org!.id, toUserId: toId, fromUserId: fromId || undefined, reason: reason || undefined }, "Request sent. Access switches when they accept.")}>
                  Ask them to take over
                </button>
              </div>
            </section>
          )}

          {rest.map((h) => (
            <section key={h.handoverId} className="rounded-2xl border-2 border-slate-100 bg-white p-5 shadow-sm">
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <h2 className="text-base font-black text-[var(--brand-ink,#06054e)]">{h.orgName}: {h.fromName} → {h.toName}</h2>
                <span className="text-xs font-black uppercase text-slate-500">{STATUS[h.status]}{h.forced ? " · on their behalf" : ""}</span>
              </div>
              <p className="text-xs font-semibold text-slate-500">Started {day(h.createdAt)} by {h.startedByName}{h.reason ? `. Reason: ${h.reason}` : ""}</p>
              {h.status === "awaiting_acceptance" && (h.startedBy === view.me.userId || view.me.role === "super-admin") && (
                <button className={`${btn} mt-2 border-2 border-slate-300 bg-white text-slate-700`} disabled={busy} onClick={() => call(`/api/admin/accounts/handover/${h.handoverId}`, "PATCH", { action: "cancel" }, "Handover cancelled.")}>Cancel</button>
              )}
              {h.status === "completed" && (
                <div className="mt-3">
                  <p className="text-sm font-black text-slate-700">Hand back checklist{h.checklistDue ? ` — due ${day(h.checklistDue)}` : ""}{h.checklistDoneAt ? " — all done" : ""}</p>
                  <ul className="mt-1 grid gap-1">
                    {h.checklist.map((c) => {
                      const mayTick = [h.fromUserId, h.toUserId].includes(view.me.userId) || view.me.role === "super-admin";
                      return (
                        <li key={c.key}>
                          <label className="flex items-center gap-2 text-sm font-semibold text-slate-700">
                            <input type="checkbox" checked={c.done} disabled={busy || !mayTick} onChange={(e) => call(`/api/admin/accounts/handover/${h.handoverId}`, "PATCH", { action: "tick", key: c.key, done: e.target.checked }, "Saved.")} />
                            {c.label}{c.done && c.doneAt ? <span className="text-xs text-slate-500"> ({day(c.doneAt)})</span> : null}
                          </label>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              )}
            </section>
          ))}
          {view.handovers.length === 0 && view.orgs.length === 0 && <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-white p-8 text-center text-sm font-semibold text-slate-500">Nothing to do here. Only an organisation&apos;s administrator, or the association above, can start a handover.</p>}
        </>
      )}
    </div>
  );
}
