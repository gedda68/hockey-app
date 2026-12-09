"use client";
// Guided setup of a new association or club: type and parent, details and branding, first administrator, review, then the result.

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import PageHeader from "@/components/admin/PageHeader";
import { useAuth } from "@/lib/auth/AuthContext";
import { slugify, validateOnboard, type Kind } from "@/lib/onboarding/rules";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const inp = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-[var(--brand-ink,#06054e)] focus:outline-none";
const btn = "rounded-xl px-4 py-2 text-xs font-black uppercase tracking-wide bg-[var(--brand-frame,#06054e)] text-white disabled:opacity-40";
const ghost = "rounded-xl px-4 py-2 text-xs font-black uppercase tracking-wide border-2 border-slate-300 text-slate-700 disabled:opacity-40";
const label = "block text-xs font-black uppercase text-slate-500";
const STEPS = ["Type", "Details", "First administrator", "Review"];

export default function OnboardingPage() {
  const { user } = useAuth();
  const isSuper = user?.role === "super-admin";
  const [step, setStep] = useState(0);
  const [kind, setKind] = useState<Kind>("club");
  const [parents, setParents] = useState<Doc[]>([]);
  const [f, setF] = useState({ name: "", id: "", code: "", parentAssociationId: "", primaryColor: "#06054e", secondaryColor: "#FFD700", accentColor: "#ffffff", logoUrl: "", firstName: "", lastName: "", email: "", username: "" });
  const [idTouched, setIdTouched] = useState(false);
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Doc | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => { fetch("/api/admin/associations?limit=300").then((r) => r.json()).then((j) => setParents(j.associations ?? [])).catch(() => undefined); }, []);

  const input = useMemo(() => ({ kind, name: f.name.trim(), id: f.id.trim().toLowerCase(), code: f.code.trim() || undefined, parentAssociationId: f.parentAssociationId || undefined, primaryColor: f.primaryColor, secondaryColor: f.secondaryColor, accentColor: f.accentColor, logoUrl: f.logoUrl.trim() || undefined, admin: { firstName: f.firstName.trim(), lastName: f.lastName.trim(), email: f.email.trim().toLowerCase(), username: f.username.trim().toLowerCase() || undefined } }), [kind, f]);
  const problems = validateOnboard(input);
  const set = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v, ...(k === "name" && !idTouched ? { id: slugify(v) } : {}) }));
  const stepProblems = (s: number) => (s === 0 ? (kind === "club" && !f.parentAssociationId ? ["Choose the association this club belongs to"] : kind === "association" && !f.parentAssociationId && !isSuper ? ["Choose the parent association"] : []) : s === 1 ? problems.filter((p) => !/administrator|username/i.test(p) && !/association this club/.test(p)) : s === 2 ? problems.filter((p) => /administrator|username/i.test(p)) : problems);

  async function create() {
    setBusy(true); setErr("");
    const res = await fetch("/api/admin/onboarding", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ...input, admin: input.admin }) });
    const j = await res.json().catch(() => ({}));
    setBusy(false);
    if (!res.ok) { setErr(j.error ?? "Could not create the organisation"); return; }
    setResult(j);
  }

  if (result) {
    const a = result.admin as Doc;
    return (
      <div className="min-h-screen bg-slate-50 pb-16">
        <PageHeader eyebrow="Onboarding" title={`${result.name} is set up`} subtitle="The organisation and its first administrator now exist." />
        <div className="mx-auto max-w-2xl space-y-4 px-4 py-6">
          <section className="rounded-2xl border-2 border-emerald-300 bg-emerald-50 p-4" aria-label="First administrator">
            <h2 className="text-lg font-black text-emerald-950">First administrator</h2>
            <p className="mt-1 text-sm font-semibold text-emerald-900">Username <b>{a.username}</b> ({a.email}) can now manage {result.name}.</p>
            {a.oneTimePassword ? (
              <div className="mt-3">
                <p className="text-sm font-bold text-emerald-900">One-time password. It won&apos;t be shown again. Pass it on securely; they&apos;ll be asked to change it when they first sign in.</p>
                <div className="mt-2 flex items-center gap-2"><code className="rounded-lg bg-white px-3 py-2 font-mono text-lg font-black tracking-wider" data-testid="one-time-password">{a.oneTimePassword}</code>
                  <button className={ghost} onClick={() => { navigator.clipboard?.writeText(a.oneTimePassword); setCopied(true); }}>{copied ? "Copied" : "Copy"}</button></div>
              </div>
            ) : <p className="mt-2 text-sm font-semibold text-emerald-900">That email already has a login, so it was given the role. Their password is unchanged.</p>}
          </section>
          <section className="rounded-2xl border-2 border-slate-200 bg-white p-4">
            <h2 className="text-lg font-black text-slate-900">Next</h2>
            <p className="text-sm font-semibold text-slate-600">Selection policy and fees are inherited from the parent body. Key committee positions have been added, vacant, for the administrator to fill.</p>
            <ul className="mt-2 space-y-1 text-sm font-bold">{(result.next as Doc[]).map((n) => <li key={n.href}><Link className="text-[var(--brand-ink,#06054e)] underline" href={n.href}>{n.label}</Link></li>)}</ul>
            <button className={ghost + " mt-4"} onClick={() => { setResult(null); setStep(0); setF({ ...f, name: "", id: "", code: "", logoUrl: "", firstName: "", lastName: "", email: "", username: "" }); setIdTouched(false); setCopied(false); }}>Set up another</button>
          </section>
        </div>
      </div>
    );
  }

  const parentName = parents.find((p) => (p.associationId ?? p.id) === f.parentAssociationId)?.name;
  return (
    <div className="min-h-screen bg-slate-50 pb-16">
      <PageHeader eyebrow="Onboarding" title="Set up a new organisation" subtitle="An association or club, with its branding, web address, first administrator and starting positions, in one go." />
      <div className="mx-auto max-w-2xl space-y-4 px-4 py-6">
        <ol className="flex gap-2 text-xs font-black uppercase" aria-label="Steps">{STEPS.map((s, i) => <li key={s} aria-current={i === step ? "step" : undefined} className={`rounded-lg px-2 py-1 ${i === step ? "bg-[var(--brand-frame,#06054e)] text-white" : i < step ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-500"}`}>{i + 1}. {s}</li>)}</ol>
        {err && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-800">{err}</p>}

        <section className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-4">
          {step === 0 && (<>
            <fieldset><legend className={label}>What are you setting up?</legend>
              <div className="mt-1 flex gap-3">{(["club", "association"] as Kind[]).map((k) => <label key={k} className="flex items-center gap-2 text-sm font-bold"><input type="radio" name="kind" checked={kind === k} onChange={() => setKind(k)} />{k === "club" ? "A club" : "An association"}</label>)}</div></fieldset>
            <label className={label}>{kind === "club" ? "Association it belongs to" : "Parent association"}{kind === "association" && isSuper ? " (leave empty for a top-level body)" : ""}
              <select className={inp + " mt-1"} value={f.parentAssociationId} onChange={(e) => set("parentAssociationId", e.target.value)}>
                <option value="">{kind === "association" && isSuper ? "None (top level)" : "Choose…"}</option>
                {parents.map((p) => <option key={p.associationId ?? p.id} value={p.associationId ?? p.id}>{p.name}</option>)}
              </select></label>
          </>)}
          {step === 1 && (<>
            <label className={label}>Name<input className={inp + " mt-1"} value={f.name} onChange={(e) => set("name", e.target.value)} /></label>
            <label className={label}>Web address<input className={inp + " mt-1"} value={f.id} onChange={(e) => { setIdTouched(true); set("id", e.target.value.toLowerCase()); }} />
              <span className="mt-1 block text-[11px] font-semibold normal-case text-slate-500">Used for the {kind}&apos;s site address and id. Letters, numbers and hyphens.</span></label>
            {kind === "association" && <label className={label}>Short code<input className={inp + " mt-1"} value={f.code} onChange={(e) => set("code", e.target.value.toUpperCase())} /></label>}
            <div className="grid grid-cols-3 gap-3">{(["primaryColor", "secondaryColor", "accentColor"] as const).map((k) => <label key={k} className={label}>{k.replace("Color", "")} colour<input type="color" className="mt-1 h-10 w-full rounded-lg border-2 border-slate-200" value={f[k]} onChange={(e) => set(k, e.target.value)} /></label>)}</div>
            <label className={label}>Logo address (optional)<input className={inp + " mt-1"} placeholder="https://…" value={f.logoUrl} onChange={(e) => set("logoUrl", e.target.value)} /></label>
          </>)}
          {step === 2 && (<>
            <p className="text-sm font-semibold text-slate-600">This person becomes the {kind === "club" ? "club" : "association"} administrator. If their email already has a login, it is given the role. Otherwise a login is created with a one-time password for you to pass on.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <label className={label}>First name<input className={inp + " mt-1"} value={f.firstName} onChange={(e) => set("firstName", e.target.value)} /></label>
              <label className={label}>Last name<input className={inp + " mt-1"} value={f.lastName} onChange={(e) => set("lastName", e.target.value)} /></label>
            </div>
            <label className={label}>Email<input type="email" className={inp + " mt-1"} value={f.email} onChange={(e) => set("email", e.target.value)} /></label>
            <label className={label}>Username (optional)<input className={inp + " mt-1"} placeholder={`${f.id || "name"}-admin`} value={f.username} onChange={(e) => set("username", e.target.value)} /></label>
          </>)}
          {step === 3 && (
            <dl className="grid grid-cols-[8rem_1fr] gap-y-1 text-sm">
              <dt className="font-black text-slate-500">Type</dt><dd className="font-bold">{kind === "club" ? "Club" : "Association"}</dd>
              <dt className="font-black text-slate-500">Name</dt><dd className="font-bold">{f.name}</dd>
              <dt className="font-black text-slate-500">Web address</dt><dd className="font-bold">{f.id}</dd>
              {parentName && <><dt className="font-black text-slate-500">Parent</dt><dd className="font-bold">{parentName}</dd></>}
              <dt className="font-black text-slate-500">Colours</dt><dd className="flex gap-1">{[f.primaryColor, f.secondaryColor, f.accentColor].map((c) => <span key={c} className="inline-block h-5 w-8 rounded border border-slate-300" style={{ background: c }} />)}</dd>
              <dt className="font-black text-slate-500">Administrator</dt><dd className="font-bold">{f.firstName} {f.lastName} ({f.email})</dd>
              <dt className="font-black text-slate-500">Inherited</dt><dd className="font-semibold text-slate-600">Selection policy and fees from the parent. Key positions added vacant.</dd>
            </dl>
          )}
        </section>

        <div className="flex justify-between">
          <button className={ghost} disabled={step === 0} onClick={() => { setStep(step - 1); setErr(""); }}>Back</button>
          {step < 3
            ? <button className={btn} disabled={stepProblems(step).length > 0} onClick={() => setStep(step + 1)} title={stepProblems(step)[0]}>Next</button>
            : <button className={btn} disabled={busy || problems.length > 0} onClick={create}>{busy ? "Creating…" : "Create organisation"}</button>}
        </div>
        {stepProblems(step)[0] && step > 0 && <p className="text-xs font-semibold text-slate-500">{stepProblems(step)[0]}</p>}
      </div>
    </div>
  );
}
