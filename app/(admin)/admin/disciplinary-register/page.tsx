"use client";

// Disciplinary Register: restricted to the President, Secretary and Member Protection Officer.
// Records are confidential. A record makes the person permanently ineligible for any position. Every read is logged,
// and every release of a record is entered in the disclosure log (President and Secretary only).

import { useEffect, useState } from "react";
import { toast } from "sonner";
import PageHeader from "@/components/admin/PageHeader";
import PersonPicker, { type Person } from "@/components/meetings/PersonPicker";

interface Rec { recordId: string; memberId: string; memberName: string; roleKey: string | null; findingDate: string; constitutionClause: string; reason: string; decisionBy: string; appeal: { lodged?: boolean; outcome?: string; date?: string } | null; memberNotifiedDate: string | null }
interface Disclosure { disclosureId: string; recordId: string; date: string; requesterType: string; requester: string; organisation: string; purpose: string; released: string; approvedBy: string[] }

const card = "rounded-2xl border bg-white p-6 shadow-sm";
const input = "w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm";
const send = (url: string, body: unknown) => fetch(url, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });

export default function DisciplinaryRegisterPage() {
  const [state, setState] = useState<{ status: "loading" | "ok" | "denied"; message?: string; records: Rec[]; canDisclose: boolean }>({ status: "loading", records: [], canDisclose: false });
  const [log, setLog] = useState<Disclosure[]>([]);
  const [tick, setTick] = useState(0);
  const [adding, setAdding] = useState(false);
  const [member, setMember] = useState<Person | null>(null);
  const [f, setF] = useState({ findingDate: "", constitutionClause: "", reason: "", decisionBy: "", memberNotifiedDate: "" });
  const [rel, setRel] = useState<{ recordId: string; requesterType: string; requester: string; organisation: string; purpose: string; released: string; approvers: Person[] } | null>(null);

  useEffect(() => {
    let live = true;
    fetch("/api/admin/disciplinary", { credentials: "include" }).then(async (r) => {
      const d = await r.json().catch(() => ({}));
      if (!live) return;
      if (!r.ok) { setState({ status: "denied", message: d.error, records: [], canDisclose: false }); return; }
      setState({ status: "ok", records: d.records ?? [], canDisclose: !!d.canDisclose });
      if (d.canDisclose) fetch("/api/admin/disciplinary/disclosures", { credentials: "include" }).then((x) => (x.ok ? x.json() : { disclosures: [] })).then((x) => { if (live) setLog(x.disclosures ?? []); });
    });
    return () => { live = false; };
  }, [tick]);

  async function add() {
    if (!member) { toast.error("Choose the member"); return; }
    const r = await send("/api/admin/disciplinary", { memberId: member.memberId, ...f });
    if (r.ok) { toast.success("Recorded. The member is now permanently ineligible for any position."); setAdding(false); setMember(null); setF({ findingDate: "", constitutionClause: "", reason: "", decisionBy: "", memberNotifiedDate: "" }); setTick((t) => t + 1); } else toast.error((await r.json()).error ?? "Failed");
  }
  async function release() {
    if (!rel) return;
    const r = await send(`/api/admin/disciplinary/${encodeURIComponent(rel.recordId)}/disclose`, { ...rel, approvedBy: rel.approvers.map((a) => a.memberId) });
    if (r.ok) { toast.success("Release logged"); setRel(null); setTick((t) => t + 1); } else toast.error((await r.json()).error ?? "Failed");
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 px-4 pb-12 pt-4 md:px-6">
      <PageHeader eyebrow="Governance" title="Disciplinary Register" subtitle="Confidential. Findings, permanent ineligibility and every release of a record"
        aside={state.status === "ok" ? <button className="rounded-lg bg-white/90 px-4 py-2 text-sm font-semibold text-slate-900" onClick={() => setAdding(true)}>Record a finding</button> : undefined} />
      {state.status === "loading" && <p className="text-sm text-slate-500">Loading…</p>}
      {state.status === "denied" && <p className={card + " text-sm text-slate-700"}>{state.message ?? "Not permitted."}</p>}
      {state.status === "ok" && (
        <>
          <p className="rounded-xl bg-amber-50 px-4 py-3 text-sm text-amber-900">Nothing here is released verbally or by phone. Get advice on privacy and defamation obligations before relying on this register, and make sure permanent ineligibility is in the constitution. Your access to this page is logged.</p>
          {adding && (
            <div className={card + " space-y-3"}>
              <h2 className="text-lg font-bold">Record a finding</h2>
              <div className="grid gap-3 sm:grid-cols-2">
                <div><p className="mb-1 text-sm font-medium">Member</p><PersonPicker value={member} onChange={setMember} /></div>
                <label className="text-sm font-medium">Date of the finding<input type="date" className={input + " mt-1"} value={f.findingDate} onChange={(e) => setF({ ...f, findingDate: e.target.value })} /></label>
                <label className="text-sm font-medium">Constitution clause<input className={input + " mt-1"} value={f.constitutionClause} onChange={(e) => setF({ ...f, constitutionClause: e.target.value })} /></label>
                <label className="text-sm font-medium">Decision made by<input className={input + " mt-1"} value={f.decisionBy} onChange={(e) => setF({ ...f, decisionBy: e.target.value })} /></label>
                <label className="text-sm font-medium">Member told in writing on<input type="date" className={input + " mt-1"} value={f.memberNotifiedDate} onChange={(e) => setF({ ...f, memberNotifiedDate: e.target.value })} /></label>
              </div>
              <label className="block text-sm font-medium">Factual description of the reason<textarea rows={3} className={input + " mt-1"} value={f.reason} onChange={(e) => setF({ ...f, reason: e.target.value })} /></label>
              <div className="flex gap-2"><button className="rounded-lg bg-red-700 px-4 py-2 text-sm font-semibold text-white" onClick={add}>Record and make permanently ineligible</button><button className="rounded-lg border px-4 py-2 text-sm" onClick={() => setAdding(false)}>Cancel</button></div>
            </div>
          )}
          <div className={card}>
            <h2 className="text-lg font-bold">Records</h2>
            {state.records.length === 0 ? <p className="mt-2 text-sm text-slate-500">No records.</p> : (
              <ul className="mt-2 divide-y text-sm">{state.records.map((r) => (
                <li key={r.recordId} className="space-y-1 py-3">
                  <p><b>{r.memberName || r.memberId}</b> · finding {r.findingDate} · clause {r.constitutionClause} · decided by {r.decisionBy}</p>
                  <p className="text-slate-700">{r.reason}</p>
                  <p className="text-xs text-slate-500">{r.appeal?.lodged ? `Appeal lodged${r.appeal.outcome ? `: ${r.appeal.outcome}` : ""}` : "No appeal"} · {r.memberNotifiedDate ? `member told ${r.memberNotifiedDate}` : "member not yet told in writing"} · permanently ineligible</p>
                  {state.canDisclose && <button className="text-xs underline" onClick={() => setRel({ recordId: r.recordId, requesterType: "governing-body", requester: "", organisation: "", purpose: "", released: "", approvers: [] })}>Log a release</button>}
                </li>))}</ul>
            )}
          </div>
          {rel && (
            <div className={card + " space-y-3"}>
              <h2 className="text-lg font-bold">Log a release</h2>
              <p className="text-sm text-slate-500">A sporting body or authority needs a written request. Another club needs a written request naming the person and the purpose, approved by two executive officers.</p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="text-sm font-medium">Who is asking<select className={input + " mt-1"} value={rel.requesterType} onChange={(e) => setRel({ ...rel, requesterType: e.target.value })}><option value="governing-body">State or national sporting body</option><option value="authority">Police, court or regulator</option><option value="other-club">Another club or organisation</option></select></label>
                <label className="text-sm font-medium">Requester<input className={input + " mt-1"} value={rel.requester} onChange={(e) => setRel({ ...rel, requester: e.target.value })} /></label>
                <label className="text-sm font-medium">Organisation<input className={input + " mt-1"} value={rel.organisation} onChange={(e) => setRel({ ...rel, organisation: e.target.value })} /></label>
                <label className="text-sm font-medium">Purpose<input className={input + " mt-1"} value={rel.purpose} onChange={(e) => setRel({ ...rel, purpose: e.target.value })} /></label>
              </div>
              <label className="block text-sm font-medium">What was released<textarea rows={2} className={input + " mt-1"} value={rel.released} onChange={(e) => setRel({ ...rel, released: e.target.value })} /></label>
              {rel.requesterType === "other-club" && (
                <div className="grid gap-3 sm:grid-cols-2">{[0, 1].map((i) => (
                  <div key={i}><p className="mb-1 text-sm font-medium">Approver {i + 1} (executive officer)</p>
                    <PersonPicker value={rel.approvers[i] ?? null} onChange={(p) => setRel({ ...rel, approvers: p ? Object.assign([...rel.approvers], { [i]: p }) : rel.approvers.filter((_, j) => j !== i) })} /></div>))}</div>
              )}
              <div className="flex gap-2"><button className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white" onClick={release}>Log release</button><button className="rounded-lg border px-4 py-2 text-sm" onClick={() => setRel(null)}>Cancel</button></div>
            </div>
          )}
          {state.canDisclose && (
            <div className={card}>
              <h2 className="text-lg font-bold">Disclosure log</h2>
              {log.length === 0 ? <p className="mt-2 text-sm text-slate-500">Nothing has been released.</p> : (
                <ul className="mt-2 divide-y text-sm">{log.map((d) => <li key={d.disclosureId} className="py-2"><b>{new Date(d.date).toLocaleDateString("en-AU")}</b> · {d.requester}, {d.organisation} · {d.purpose} · released: {d.released}{d.approvedBy.length ? ` · approved by ${d.approvedBy.length}` : ""}</li>)}</ul>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
