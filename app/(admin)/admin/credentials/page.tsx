// app/(admin)/admin/credentials/page.tsx
// Coach accreditation, umpire level and safety requirements. People lodge a credential with proof; the
// association's verifying office confirms it. Evidence opens only through a logged viewer.

"use client";

import MemberPicker from "@/components/admin/MemberPicker";
import { useCallback, useEffect, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";
import { useAuth } from "@/lib/auth/AuthContext";
import { BASES, BASIS_LABEL, DEFAULT_LADDER, KIND_LABEL, SAFETY_SCHEMES, type Basis, type Kind } from "@/lib/credentials/rules";

interface Cred {
  credentialId: string; memberName: string; kind: Kind; label: string; status: string; effectiveStatus?: string;
  basis?: string; origin?: string; statement?: string; kindKey?: string; issuedOn?: string; expiresOn?: string; evidence?: { evidenceId: string; name: string }[];
  steps?: { action: string; byName?: string; at: string; reason?: string }[];
}

const input = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-[var(--brand-ink,#06054e)] focus:outline-none";
const btn = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide";
const day = (s?: string) => (s ? new Date(s).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric" }) : "no expiry");
const BADGE: Record<string, string> = { verified: "bg-emerald-100 text-emerald-800", expiring: "bg-amber-100 text-amber-800", expired: "bg-red-100 text-red-700", pending: "bg-slate-100 text-slate-700", rejected: "bg-red-100 text-red-700", withdrawn: "bg-slate-100 text-slate-500" };

export default function CredentialsPage() {
  const [rows, setRows] = useState<Cred[]>([]);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [kind, setKind] = useState<Kind>("coach");
  const [basis, setBasis] = useState<Basis>("accreditation");
  const { user } = useAuth();
  const [ladders, setLadders] = useState<Record<string, { key: string; label: string }[]>>({});
  const [grant, setGrant] = useState<Record<string, string>>({});
  const [files, setFiles] = useState<File[]>([]);
  const [note, setNote] = useState<Record<string, string>>({});

  useEffect(() => {
    if (!user?.associationId) return;
    for (const k of ["coach", "umpire", "technical"]) {
      fetch(`/api/admin/credential-ladders/${user.associationId}?kind=${k}`).then((r) => r.json()).then((d) => d.levels && setLadders((l) => ({ ...l, [k]: d.levels }))).catch(() => undefined);
    }
  }, [user?.associationId]);
  const ladderFor = (k: string) => ladders[k] ?? DEFAULT_LADDER;

  const load = useCallback(async () => {
    const res = await fetch("/api/admin/credentials");
    const d = await res.json();
    if (!res.ok) { setError(d.error ?? "Failed to load"); return; }
    setRows(d.credentials);
  }, []);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  async function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true); setError("");
    const fd = new FormData(e.currentTarget);
    fd.delete("files");
    files.forEach((f) => fd.append("files", f));
    if (!String(fd.get("memberId") ?? "").trim()) fd.delete("memberId");
    const res = await fetch("/api/admin/credentials", { method: "POST", body: fd });
    const d = await res.json();
    setBusy(false);
    if (!res.ok) { setError(d.error ?? "Failed to send"); return; }
    setFiles([]); (e.target as HTMLFormElement).reset(); setKind("coach"); setBasis("accreditation"); load();
  }

  async function act(id: string, action: string) {
    setError("");
    const res = await fetch(`/api/admin/credentials/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, reason: note[id] ?? "", ...(action === "verify" && grant[id] ? { grantLevelKey: grant[id] } : {}) }) });
    const d = await res.json();
    if (!res.ok) { setError(d.error ?? "Failed"); return; }
    setNote((n) => ({ ...n, [id]: "" })); load();
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-8">
      <PageHeader eyebrow="Selection" title="Credentials" subtitle="Coach accreditation, umpire level and safety requirements. Proof is private to the verifying office." />
      {["super-admin", "association-admin", "assoc-coach", "assoc-competition"].includes(user?.role ?? "") && (
        <p className="text-sm font-semibold text-slate-600">Have a HockeyEd report? <a href="/admin/credentials/import" className="font-black underline">Import accreditations from HockeyEd</a> to add levels and renewal dates for many people at once.</p>
      )}
      {error && <p className="rounded-xl bg-red-50 px-4 py-3 text-sm font-bold text-red-700">{error}</p>}

      <form onSubmit={submit} className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-5">
        <h2 className="text-sm font-black uppercase tracking-wide text-slate-700">Add a credential</h2>
        <div className="grid gap-3 md:grid-cols-3">
          <label className="text-xs font-bold text-slate-600">Kind
            <select name="kind" value={kind} onChange={(e) => setKind(e.target.value as Kind)} className={input}>
              {(Object.keys(KIND_LABEL) as Kind[]).map((k) => <option key={k} value={k}>{KIND_LABEL[k]}</option>)}
            </select>
          </label>
          {kind === "safety" ? (
            <label className="text-xs font-bold text-slate-600">Requirement
              <select name="scheme" className={input}>{SAFETY_SCHEMES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}</select>
            </label>
          ) : (
            <label className="text-xs font-bold text-slate-600">Level
              <select name="levelKey" className={input}>{ladderFor(kind).map((l) => <option key={l.key} value={l.key}>{l.label}</option>)}</select>
            </label>
          )}
          <label className="text-xs font-bold text-slate-600">Member <span className="font-normal">(blank for yourself)</span><MemberPicker name="memberId" className={input} /></label>
          <label className="text-xs font-bold text-slate-600">Issued<input type="date" name="issuedOn" required className={input} /></label>
          <label className="text-xs font-bold text-slate-600">Expires <span className="font-normal">(if it does)</span><input type="date" name="expiresOn" className={input} /></label>
        </div>
        {kind !== "safety" && (
          <div className="space-y-2">
            <label className="block text-xs font-bold text-slate-600">How is this level held?
              <select name="basis" value={basis} onChange={(e) => setBasis(e.target.value as Basis)} className={input}>
                {BASES.map((b) => <option key={b} value={b}>{BASIS_LABEL[b]}</option>)}
              </select>
            </label>
            {basis !== "accreditation" && (
              <>
                {basis === "overseas" && <label className="block text-xs font-bold text-slate-600">Country and issuing body<input name="origin" className={input} placeholder="e.g. England Hockey" /></label>}
                <label className="block text-xs font-bold text-slate-600">Your experience
                  <textarea name="statement" rows={3} minLength={20} className={input} placeholder="Years officiating, competitions and levels, and who can confirm it" />
                </label>
                <p className="text-xs font-semibold text-amber-700">The verifying office decides which level to recognise; it may differ from the one you ask for.</p>
              </>
            )}
          </div>
        )}
        <div className="text-xs font-bold text-slate-600">
          Proof (image or PDF)
          <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" multiple className={input} onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 5))} />
        </div>
        <button disabled={busy} className={`${btn} bg-[var(--brand-frame,#06054e)] text-white disabled:opacity-50`}>{busy ? "Sending…" : "Send for verification"}</button>
      </form>

      <div className="space-y-3">
        {rows.length === 0 && <p className="text-sm font-semibold text-slate-500">No credentials yet.</p>}
        {rows.map((c) => {
          const st = c.effectiveStatus ?? c.status;
          return (
            <div key={c.credentialId} className="rounded-2xl border-2 border-slate-200 bg-white p-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-black text-slate-800">{c.memberName} · {c.label}</p>
                <span className={`rounded-full px-3 py-1 text-xs font-black ${BADGE[st] ?? BADGE.pending}`}>{st}</span>
              </div>
              {c.basis && c.basis !== "accreditation" && <p className="mt-1 text-xs font-semibold text-slate-600">{BASIS_LABEL[c.basis as Basis]}{c.origin ? ` · ${c.origin}` : ""}{c.statement ? ` · “${c.statement}”` : ""}</p>}
              {c.issuedOn && <p className="text-xs font-semibold text-slate-500">Issued {day(c.issuedOn)} · expires {day(c.expiresOn)}</p>}
              {!!c.evidence?.length && (
                <p className="mt-2 text-xs font-bold text-slate-600">Proof: {c.evidence.map((ev) => (
                  <a key={ev.evidenceId} className="mr-3 underline" target="_blank" rel="noreferrer" href={`/api/admin/credentials/${c.credentialId}/evidence/${ev.evidenceId}`}>{ev.name}</a>
                ))}<span className="font-normal">(each view by the verifying office is logged)</span></p>
              )}
              {!!c.steps?.length && (
                <ul className="mt-2 space-y-0.5 text-xs text-slate-500">{c.steps.map((s, i) => <li key={i}>{s.action} · {s.byName ?? "—"} · {day(s.at)}{s.reason ? ` · “${s.reason}”` : ""}</li>)}</ul>
              )}
              {c.status === "pending" && c.steps && (
                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <input className={`${input} max-w-xs`} placeholder="Reason (to reject, or the basis for recognising experience)" value={note[c.credentialId] ?? ""} onChange={(e) => setNote((n) => ({ ...n, [c.credentialId]: e.target.value }))} />
                  {c.kind !== "safety" && (
                    <select className={`${input} max-w-[10rem]`} value={grant[c.credentialId] ?? ""} onChange={(e) => setGrant((g) => ({ ...g, [c.credentialId]: e.target.value }))} aria-label="Recognise level">
                      <option value="">Level as claimed</option>
                      {ladderFor(c.kind).map((l) => <option key={l.key} value={l.key}>Recognise {l.label}</option>)}
                    </select>
                  )}
                  <button onClick={() => act(c.credentialId, "verify")} className={`${btn} bg-emerald-100 text-emerald-800`}>Verify</button>
                  <button onClick={() => act(c.credentialId, "reject")} className={`${btn} bg-amber-100 text-amber-800`}>Reject</button>
                  <button onClick={() => act(c.credentialId, "withdraw")} className={`${btn} bg-slate-100 text-slate-700`}>Withdraw</button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
