"use client";

// AGM appointments: enter the positions elected at an AGM or committee meeting in one go. Each person is invited;
// their role starts when they accept and ends on the term end date (by default the next AGM).

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { toast } from "sonner";
import PageHeader from "@/components/admin/PageHeader";
import { defaultTermEnd } from "@/lib/access/agm";

interface RoleOpt { key: string; name: string; category: string; level: number; scope: string; blueCardRequired: boolean }
interface Person { memberId: string; name: string }
interface Opt { value: string; label: string }
interface Row { id: number; roleKey: string; person: Person | null; q: string; scopeValue: string }
interface Result { index: number; ok: boolean; memberName?: string; roleKey?: string; error?: string; memberId?: string }

const inputCls = "w-full rounded-lg border border-slate-300 bg-white px-2 py-1.5 text-sm";
let nextId = 1;
const blank = (): Row => ({ id: nextId++, roleKey: "", person: null, q: "", scopeValue: "" });
const today = () => new Date().toISOString().slice(0, 10);

function PersonPick({ row, onChange }: { row: Row; onChange: (r: Partial<Row>) => void }) {
  const [found, setFound] = useState<Person[]>([]);
  const results = row.person || row.q.trim().length < 3 ? [] : found;
  useEffect(() => {
    if (row.person || row.q.trim().length < 3) return;
    const t = setTimeout(async () => {
      const r = await fetch(`/api/member/people-search?q=${encodeURIComponent(row.q.trim())}`, { credentials: "include" });
      setFound(r.ok ? (await r.json()).people ?? [] : []);
    }, 250);
    return () => clearTimeout(t);
  }, [row.q, row.person]);
  if (row.person) return <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 px-2 py-1.5 text-sm"><span>{row.person.name}</span><button type="button" className="text-xs underline" onClick={() => onChange({ person: null, q: "" })}>Change</button></div>;
  return (
    <div className="relative">
      <input className={inputCls} placeholder="Type a name or member number…" value={row.q} onChange={(e) => onChange({ q: e.target.value })} />
      {results.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-52 w-full overflow-auto rounded-lg border bg-white shadow-lg">
          {results.map((p) => <li key={p.memberId}><button type="button" className="block w-full px-3 py-1.5 text-left text-sm hover:bg-slate-100" onClick={() => onChange({ person: p, q: "" })}>{p.name} <span className="text-xs text-slate-400">{p.memberId}</span></button></li>)}
        </ul>
      )}
    </div>
  );
}

export default function AgmAppointmentsPage() {
  const [roles, setRoles] = useState<RoleOpt[]>([]);
  const [teams, setTeams] = useState<Opt[]>([]);
  const [ages, setAges] = useState<Opt[]>([]);
  const [meeting, setMeeting] = useState(`AGM ${new Date().getFullYear()}`);
  const [meetingDate, setMeetingDate] = useState(today());
  const [termEnd, setTermEnd] = useState(defaultTermEnd(today()));
  const [termTouched, setTermTouched] = useState(false);
  const [rows, setRows] = useState<Row[]>(() => [blank(), blank(), blank()]);
  const [busy, setBusy] = useState(false);
  const [results, setResults] = useState<Result[] | null>(null);

  useEffect(() => {
    (async () => {
      const r = await fetch("/api/member/role-appointments/options", { credentials: "include" });
      if (r.ok) setRoles((await r.json()).roles ?? []);
      const so = await fetch("/api/member/role-appointments/scope-options", { credentials: "include" });
      if (so.ok) { const d = await so.json(); setTeams(d.teams ?? []); setAges(d.ageGroups ?? []); }
    })();
  }, []);

  const byKey = useMemo(() => new Map(roles.map((r) => [r.key, r])), [roles]);
  const grouped = useMemo(() => {
    const m = new Map<string, RoleOpt[]>();
    for (const r of roles) m.set(r.category, [...(m.get(r.category) ?? []), r]);
    return [...m.entries()];
  }, [roles]);
  const set = (id: number, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.id === id ? { ...r, ...patch } : r)));

  const scopeBody = (row: Row) => {
    const role = byKey.get(row.roleKey);
    if (!role || !row.scopeValue) return {};
    const v = row.scopeValue.split(",").map((x) => x.trim()).filter(Boolean);
    return role.scope === "team" ? { teamIds: v } : role.scope === "ageGroup" ? { ageGroups: v } : role.scope === "repSquad" ? { repSquadIds: v } : role.scope === "assignedMatches" ? { fixtureIds: v } : {};
  };

  const ready = rows.filter((r) => r.roleKey && r.person);
  async function submit() {
    if (!ready.length) { toast.error("Add at least one person and role"); return; }
    setBusy(true);
    try {
      const r = await fetch("/api/member/role-appointments/batch", {
        method: "POST", credentials: "include", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ termLabel: meeting, termEnd, appointments: ready.map((row) => ({ roleKey: row.roleKey, memberId: row.person!.memberId, ...scopeBody(row) })) }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(j.error || "Couldn't send the invitations"); return; }
      setResults(j.results);
      toast.success(`${j.sent} invitation${j.sent === 1 ? "" : "s"} sent${j.failed ? `, ${j.failed} need attention` : ""}`);
      // Keep only the rows that failed so they can be fixed and sent again.
      const failed = new Set((j.results as Result[]).filter((x) => !x.ok).map((x) => ready[x.index]?.id));
      setRows((rs) => { const left = rs.filter((x) => failed.has(x.id)); return left.length ? left : [blank()]; });
    } finally { setBusy(false); }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5 p-4 sm:p-6">
      <PageHeader eyebrow="Roles" title="AGM appointments" subtitle="Enter the positions elected at the meeting. Each person is invited, their role starts when they accept, and it ends on the term end date." detail={<Link className="underline" href="/admin/role-appointments">Appoint one person instead</Link>} />

      <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
        <label className="text-sm"><span className="mb-1 block text-xs font-semibold uppercase text-slate-500">Meeting</span><input className={inputCls} value={meeting} onChange={(e) => setMeeting(e.target.value)} maxLength={60} /></label>
        <label className="text-sm"><span className="mb-1 block text-xs font-semibold uppercase text-slate-500">Meeting date</span><input type="date" className={inputCls} value={meetingDate} onChange={(e) => { setMeetingDate(e.target.value); if (!termTouched) setTermEnd(defaultTermEnd(e.target.value)); }} /></label>
        <label className="text-sm"><span className="mb-1 block text-xs font-semibold uppercase text-slate-500">Term ends (next AGM)</span><input type="date" className={inputCls} value={termEnd} min={today()} onChange={(e) => { setTermEnd(e.target.value); setTermTouched(true); }} /></label>
      </section>

      <section className="space-y-2 rounded-xl border border-slate-200 bg-white p-4">
        <div className="hidden grid-cols-[1.2fr_1.4fr_1fr_auto] gap-2 text-xs font-semibold uppercase text-slate-500 sm:grid"><span>Position</span><span>Person</span><span>Team / group</span><span /></div>
        {rows.map((row) => {
          const role = byKey.get(row.roleKey);
          const opts = role?.scope === "team" ? teams : role?.scope === "ageGroup" ? ages : [];
          const needsScope = !!role && ["team", "ageGroup", "repSquad", "assignedMatches"].includes(role.scope);
          return (
            <div key={row.id} className="grid gap-2 sm:grid-cols-[1.2fr_1.4fr_1fr_auto] sm:items-start">
              <select className={inputCls} value={row.roleKey} onChange={(e) => set(row.id, { roleKey: e.target.value, scopeValue: "" })} aria-label="Position">
                <option value="">Choose a position…</option>
                {grouped.map(([cat, rs]) => <optgroup key={cat} label={cat}>{rs.map((r) => <option key={r.key} value={r.key}>{r.name}</option>)}</optgroup>)}
              </select>
              <PersonPick row={row} onChange={(p) => set(row.id, p)} />
              {needsScope ? (opts.length > 0
                ? <select className={inputCls} value={row.scopeValue} onChange={(e) => set(row.id, { scopeValue: e.target.value })} aria-label="Team or group"><option value="">Choose…</option>{opts.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
                : <input className={inputCls} placeholder="Ids, comma separated" value={row.scopeValue} onChange={(e) => set(row.id, { scopeValue: e.target.value })} />)
                : <span className="py-1.5 text-xs text-slate-400">{role ? "Whole organisation" : ""}</span>}
              <button type="button" aria-label="Remove row" className="rounded px-2 py-1 text-slate-400 hover:text-red-600" onClick={() => setRows((rs) => (rs.length > 1 ? rs.filter((r) => r.id !== row.id) : [blank()]))}>✕</button>
              {role?.blueCardRequired && <p className="text-xs text-amber-700 sm:col-span-4">{role.name} works with juniors: it stays inactive until a valid Blue Card / WWCC is on their record.</p>}
            </div>
          );
        })}
        <div className="flex flex-wrap items-center gap-3 pt-2">
          <button type="button" className="rounded-lg border border-slate-300 px-3 py-1.5 text-sm" onClick={() => setRows((rs) => [...rs, blank()])}>+ Add another position</button>
          <button type="button" disabled={busy || !ready.length || !termEnd} onClick={submit} className="ml-auto rounded-lg bg-slate-900 px-5 py-2 text-sm font-semibold text-white disabled:opacity-40">{busy ? "Sending…" : `Send ${ready.length || ""} invitation${ready.length === 1 ? "" : "s"}`}</button>
        </div>
      </section>

      {results && (
        <section className="rounded-xl border border-slate-200 bg-white p-4 text-sm">
          <h2 className="mb-2 font-semibold">Result</h2>
          <ul className="space-y-1">
            {results.map((r) => <li key={r.index} className={r.ok ? "text-emerald-700" : "text-red-700"}>{r.ok ? "✓ Invited" : "✕ Not sent"} {r.memberName ?? r.memberId} · {byKey.get(r.roleKey ?? "")?.name ?? r.roleKey}{r.error ? `: ${r.error}` : ""}</li>)}
          </ul>
          <p className="mt-2 text-xs text-slate-500">People accept from their My appointments page. Anyone not sent stays in the table above so you can fix it and send again.</p>
        </section>
      )}
    </div>
  );
}
