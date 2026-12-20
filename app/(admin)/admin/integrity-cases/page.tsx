"use client";
// Concerns and integrity cases: what you are on, and the next steps your role allows.
import { useCallback, useEffect, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";
import { CATEGORIES, FLAG_LABELS, type Case, type CaseRole } from "@/lib/integrity/rules";

type V = Partial<Case> & { roles: CaseRole[]; anonymous?: boolean; outcome?: { outcome: string } };
type Person = { memberId: string; name: string };
const inp = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800";
const btn = "rounded-xl px-3 py-1.5 text-xs font-black uppercase bg-[var(--brand-frame,#06054e)] text-white disabled:opacity-40";
const label = (id?: string) => CATEGORIES.find((c) => c.id === id)?.label ?? id;

export default function IntegrityCasesPage() {
  const [cases, setCases] = useState<V[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [sel, setSel] = useState<V | null>(null);
  const [err, setErr] = useState(""); const [msg, setMsg] = useState("");
  const [form, setForm] = useState<Record<string, string>>({});
  const [q, setQ] = useState(""); const [found, setFound] = useState<Person[]>([]);
  const [panel, setPanel] = useState<Person[]>([]); const [chair, setChair] = useState("");
  const f = (k: string) => form[k] ?? "";
  const setF = (k: string, v: string) => setForm((p) => ({ ...p, [k]: v }));

  const load = useCallback(async () => {
    const d = await fetch("/api/admin/integrity-cases").then((r) => r.json()).catch(() => ({}));
    setCases(d.cases ?? []); setLoaded(true);
  }, []);
  useEffect(() => {
    fetch("/api/admin/integrity-cases").then((r) => r.json()).then((d) => { setCases(d.cases ?? []); setLoaded(true); }).catch(() => setLoaded(true));
  }, []);

  async function act(body: Record<string, unknown>, done: string) {
    if (!sel?.caseId) return;
    setErr(""); setMsg("");
    const res = await fetch(`/api/admin/integrity-cases/${sel.caseId}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json().catch(() => ({}));
    if (!res.ok) { setErr(d.error ?? "Could not save"); return; }
    setMsg(done); setSel(d.case); setForm({}); void load();
  }
  async function search() {
    const d = await fetch(`/api/admin/integrity-cases?people=${encodeURIComponent(q)}`).then((r) => r.json()).catch(() => ({}));
    setFound(d.people ?? []);
  }
  const is = (r: CaseRole) => !!sel?.roles.includes(r);
  const people = (onPick: (p: Person) => void) => (
    <div className="space-y-1">
      <div className="flex gap-2"><input aria-label="Search people" className={inp} placeholder="Search by name" value={q} onChange={(e) => setQ(e.target.value)} /><button className={btn} onClick={() => void search()}>Search</button></div>
      {found.map((p) => <button key={p.memberId} className="mr-2 rounded-lg border px-2 py-1 text-xs font-bold" onClick={() => onPick(p)}>{p.name}</button>)}
    </div>
  );

  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PageHeader eyebrow="Governance" title="Concerns and cases" subtitle="Cases you are part of. You only see what your role on each case allows." />
      <div className="mx-auto grid max-w-6xl gap-4 px-4 py-6 md:grid-cols-[320px_1fr]">
        <div className="space-y-2">
          <a href="/report-concern" className="block text-xs font-black uppercase text-[var(--brand-ink,#06054e)] underline">Raise a concern</a>
          {!loaded ? <p role="status" className="text-sm font-semibold text-slate-500">Loading…</p> : cases.length === 0 && <p className="text-sm font-semibold text-slate-500">No cases.</p>}
          {cases.map((c) => (
            <button key={c.caseId} onClick={() => { setSel(c); setMsg(""); setErr(""); }} className={`w-full rounded-2xl bg-white p-3 text-left shadow ${sel?.caseId === c.caseId ? "ring-2 ring-[var(--brand-ink,#06054e)]" : ""}`}>
              <p className="text-xs font-black uppercase text-slate-500">{c.ref} · {c.status} · {c.roles.join(", ")}</p>
              <p className="text-sm font-black text-slate-900">{c.summary}</p>
            </button>
          ))}
        </div>

        {sel && (
          <div className="space-y-4 rounded-2xl bg-white p-4 shadow">
            {err && <p className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-700">{err}</p>}
            {msg && <p className="rounded-xl bg-emerald-50 p-3 text-sm font-bold text-emerald-700">{msg}</p>}
            <div>
              <p className="text-xs font-black uppercase text-slate-500">{sel.ref} · {label(sel.category)} · level {sel.level} · {sel.status}</p>
              <h2 className="text-xl font-black text-slate-900">{sel.summary}</h2>
              {sel.description && <p className="whitespace-pre-wrap text-sm font-semibold text-slate-700">{sel.description}</p>}
              {sel.anonymous && <p className="text-xs font-bold text-amber-700">Anonymous report: the person can&apos;t be contacted.</p>}
              {sel.outcome && <p className="text-sm font-black text-emerald-800">Outcome: {sel.outcome.outcome.replace("_", " ")}</p>}
            </div>

            {(sel.flags ?? []).map((fl) => (
              <div key={fl.kind} className="rounded-xl border-2 border-red-200 bg-red-50 p-3 text-sm">
                <p className="font-black text-red-800">Mandatory referral: {FLAG_LABELS[fl.kind]}</p>
                {fl.resolution ? <p className="font-semibold text-slate-700">{fl.resolution.type === "referred" ? `Referred to ${fl.resolution.to}${fl.resolution.reference ? ` (${fl.resolution.reference})` : ""}` : `Not required: ${fl.resolution.note}`}</p>
                  : is("manager") && (
                    <div className="space-y-1">
                      <input aria-label="Referred to" className={inp} placeholder="Referred to (organisation)" value={f("to")} onChange={(e) => setF("to", e.target.value)} />
                      <input aria-label="Reference" className={inp} placeholder="Their reference (optional)" value={f("reference")} onChange={(e) => setF("reference", e.target.value)} />
                      <button className={btn} onClick={() => act({ action: "resolve_flag", kind: fl.kind, type: "referred", to: f("to"), reference: f("reference") }, "Referral recorded")}>Record referral</button>
                      <input aria-label="Why not required" className={inp} placeholder="Or: why a referral isn't required" value={f("why")} onChange={(e) => setF("why", e.target.value)} />
                      <button className={btn} onClick={() => act({ action: "resolve_flag", kind: fl.kind, type: "not_required", note: f("why") }, "Recorded")}>Not required</button>
                    </div>
                  )}
              </div>
            ))}

            {is("manager") && sel.status === "lodged" && (
              <div className="space-y-2"><p className="font-black">Triage</p>
                <select aria-label="Triage outcome" className={inp} value={f("tri")} onChange={(e) => setF("tri", e.target.value)}><option value="">Choose…</option><option value="investigate">Investigate</option><option value="mediate">Mediate</option><option value="dismiss">Dismiss</option><option value="refer_out">Refer elsewhere</option></select>
                <textarea aria-label="Triage reason" className={inp} rows={2} placeholder="Why" value={f("triNote")} onChange={(e) => setF("triNote", e.target.value)} />
                <button className={btn} onClick={() => act({ action: "triage", outcome: f("tri"), note: f("triNote") }, "Triaged")}>Save triage</button></div>
            )}
            {is("manager") && sel.respondentId && !sel.respondentNotifiedAt && sel.status !== "lodged" && (
              <button className={btn} onClick={() => act({ action: "notify_respondent", shareComplainantIdentity: false }, "Respondent told")}>Tell the respondent</button>
            )}
            {is("manager") && sel.status === "triaged" && (
              <div className="space-y-2"><p className="font-black">Appoint an investigator (not a party, not you)</p>
                {people((p) => act({ action: "assign_investigator", memberId: p.memberId }, `${p.name} appointed`))}</div>
            )}
            {is("investigator") && sel.status === "investigating" && (
              <div className="space-y-2"><p className="font-black">Findings</p>
                <textarea aria-label="Findings" className={inp} rows={5} value={f("findings")} onChange={(e) => setF("findings", e.target.value)} />
                <button className={btn} onClick={() => act({ action: "submit_findings", text: f("findings") }, "Findings submitted")}>Submit findings</button></div>
            )}
            {is("manager") && sel.status === "investigating" && sel.findings && (
              <div className="space-y-2"><p className="font-black">Convene a panel (3 or more, odd, uninvolved)</p>
                {people((p) => setPanel((x) => (x.some((y) => y.memberId === p.memberId) ? x : [...x, p])))}
                {panel.map((p) => <label key={p.memberId} className="block text-sm font-semibold"><input type="radio" name="chair" checked={chair === p.memberId} onChange={() => setChair(p.memberId)} /> {p.name} (chair)</label>)}
                <button className={btn} disabled={panel.length < 3} onClick={() => act({ action: "convene_panel", panel: panel.map((p) => p.memberId), chairId: chair }, "Panel convened")}>Convene panel</button></div>
            )}
            {is("panel") && sel.status === "hearing" && !sel.decision && (
              <div className="space-y-2"><p className="font-black">Propose the decision (chair)</p>
                <select aria-label="Outcome" className={inp} value={f("out")} onChange={(e) => setF("out", e.target.value)}><option value="">Outcome…</option><option value="upheld">Upheld</option><option value="partly_upheld">Partly upheld</option><option value="not_upheld">Not upheld</option></select>
                <textarea aria-label="Reasons" className={inp} rows={4} placeholder="Reasons" value={f("reasons")} onChange={(e) => setF("reasons", e.target.value)} />
                <input aria-label="Suspension from" type="date" className={inp} value={f("from")} onChange={(e) => setF("from", e.target.value)} />
                <input aria-label="Suspension to" type="date" className={inp} value={f("to")} onChange={(e) => setF("to", e.target.value)} />
                <button className={btn} onClick={() => act({ action: "propose_decision", outcome: f("out"), reasons: f("reasons"), sanctions: f("from") ? [{ kind: "suspension", appliesTo: ["playing", "officiating", "coaching"], from: f("from"), ...(f("to") ? { to: f("to") } : {}) }] : [] }, "Proposed. A second panel member must confirm.")}>Propose decision</button></div>
            )}
            {is("panel") && sel.decision && !sel.decision.confirmedBy && (
              <div className="space-y-1"><p className="font-black">Proposed: {sel.decision.outcome.replace("_", " ")}</p><p className="text-sm font-semibold">{sel.decision.reasons}</p>
                <button className={btn} onClick={() => act({ action: "confirm_decision" }, "Decision confirmed")}>Confirm (a different member than the proposer)</button></div>
            )}
            {is("manager") && sel.status !== "closed" && (
              <div className="space-y-2 border-t pt-3">
                <input aria-label="Closing note" className={inp} placeholder="Closing note" value={f("close")} onChange={(e) => setF("close", e.target.value)} />
                <div className="flex gap-2"><button className={btn} onClick={() => act({ action: "close", note: f("close") }, "Closed")}>Close case</button>
                  <button className={btn} onClick={() => act({ action: "escalate", reason: f("close") }, "Escalated")}>Escalate (reason in the box)</button></div>
              </div>
            )}
            {(is("manager") || is("investigator") || is("panel")) && (
              <div className="space-y-1 border-t pt-3"><p className="text-xs font-black uppercase text-slate-500">Timeline</p>
                {(sel.timeline ?? []).map((t, i) => <p key={i} className="text-xs font-semibold text-slate-600">{new Date(t.at).toLocaleString("en-AU")} · {t.kind}{t.note ? `: ${t.note}` : ""}</p>)}
                <input aria-label="Note" className={inp} placeholder="Add a note" value={f("note")} onChange={(e) => setF("note", e.target.value)} />
                <button className={btn} onClick={() => act({ action: "note", note: f("note") }, "Note added")}>Add note</button></div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
