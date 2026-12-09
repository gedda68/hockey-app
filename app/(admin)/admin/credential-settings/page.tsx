// app/(admin)/admin/credential-settings/page.tsx
// Association settings for credentials: the coach accreditation and umpire level ladders (lowest first), and the
// minimum umpire level for each division and match type. The most specific rule wins.

"use client";

import { useCallback, useEffect, useState } from "react";
import PageHeader from "@/components/admin/PageHeader";
import { useAuth } from "@/lib/auth/AuthContext";

interface Level { key: string; label: string }
interface Rule { seasonCompetitionId?: string; matchLevel?: string; umpireGroup?: string; minLevelKey: string }
interface Option { key: string; label: string }

const input = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 focus:border-[var(--brand-ink,#06054e)] focus:outline-none";
const btn = "rounded-xl px-3 py-1.5 text-xs font-black uppercase tracking-wide";
const slug = (label: string) => label.trim().toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");

function LadderEditor({ title, kind, associationId, onSaved }: { title: string; kind: "coach" | "umpire"; associationId: string; onSaved?: () => void }) {
  const [levels, setLevels] = useState<Level[]>([]);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  const load = useCallback(async () => {
    const res = await fetch(`/api/admin/credential-ladders/${associationId}?kind=${kind}`);
    const d = await res.json();
    if (res.ok) setLevels((d.levels as Level[]).map((l) => ({ key: l.key, label: l.label })));
  }, [associationId, kind]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const move = (i: number, d: -1 | 1) => setLevels((ls) => { const n = [...ls]; const j = i + d; if (j < 0 || j >= n.length) return ls; [n[i], n[j]] = [n[j], n[i]]; return n; });

  async function save() {
    setErr(""); setMsg("");
    const body = { kind, levels: levels.map((l) => ({ key: l.key || slug(l.label), label: l.label })) };
    const res = await fetch(`/api/admin/credential-ladders/${associationId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const d = await res.json();
    if (!res.ok) { setErr(d.error ?? "Failed"); return; }
    setMsg("Saved"); onSaved?.(); load();
  }

  return (
    <section className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-5">
      <h2 className="text-sm font-black uppercase tracking-wide text-slate-700">{title}</h2>
      <p className="text-xs font-semibold text-slate-500">Lowest level first. People already holding a level keep it; renaming a level keeps its place, but removing one that is in use stops it counting.</p>
      {levels.map((l, i) => (
        <div key={i} className="flex items-center gap-2">
          <span className="w-6 text-xs font-black text-slate-400">{i + 1}</span>
          <input className={input} value={l.label} onChange={(e) => setLevels((ls) => ls.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
          <button onClick={() => move(i, -1)} className={`${btn} bg-slate-100 text-slate-700`} aria-label="Move up">↑</button>
          <button onClick={() => move(i, 1)} className={`${btn} bg-slate-100 text-slate-700`} aria-label="Move down">↓</button>
          <button onClick={() => setLevels((ls) => ls.filter((_, j) => j !== i))} className={`${btn} bg-red-50 text-red-700`}>Remove</button>
        </div>
      ))}
      <div className="flex items-center gap-2">
        <button onClick={() => setLevels((ls) => [...ls, { key: "", label: "" }])} className={`${btn} bg-slate-100 text-slate-700`}>Add level</button>
        <button onClick={save} className={`${btn} bg-[var(--brand-frame,#06054e)] text-white`}>Save ladder</button>
        {msg && <span className="text-xs font-bold text-emerald-700">{msg}</span>}
        {err && <span className="text-xs font-bold text-red-700">{err}</span>}
      </div>
    </section>
  );
}

export default function CredentialSettingsPage() {
  const { user } = useAuth();
  const [associationId, setAssociationId] = useState("");
  const [rules, setRules] = useState<Rule[]>([]);
  const [ladder, setLadder] = useState<Option[]>([]);
  const [matchLevels, setMatchLevels] = useState<Option[]>([]);
  const [divisions, setDivisions] = useState<Option[]>([]);
  const [msg, setMsg] = useState("");
  const [err, setErr] = useState("");

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { if (user?.associationId) setAssociationId(user.associationId); }, [user?.associationId]);

  const load = useCallback(async () => {
    if (!associationId) return;
    const [r, sc] = await Promise.all([
      fetch(`/api/admin/officiating-requirements/${associationId}`).then((x) => x.json()),
      fetch(`/api/admin/associations/${associationId}/season-competitions`).then((x) => x.json()).catch(() => ({})),
    ]);
    setRules(r.rules ?? []);
    setLadder((r.ladder ?? []).map((l: Level) => ({ key: l.key, label: l.label })));
    setMatchLevels(r.matchLevels ?? []);
    setDivisions((sc.seasonCompetitions ?? []).map((c: { seasonCompetitionId: string; label: string }) => ({ key: c.seasonCompetitionId, label: c.label })));
  }, [associationId]);
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load(); }, [load]);

  const setRule = (i: number, patch: Partial<Rule>) => setRules((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  async function save() {
    setErr(""); setMsg("");
    const res = await fetch(`/api/admin/officiating-requirements/${associationId}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ rules }) });
    const d = await res.json();
    if (!res.ok) { setErr(d.error ?? "Failed"); return; }
    setMsg("Saved");
  }

  const isSuper = user?.role === "super-admin";
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 md:p-8">
      <PageHeader eyebrow="Selection" title="Credential settings" subtitle="Levels for coach accreditation and umpiring, and the minimum umpire level for each division and match type." />
      {isSuper && (
        <label className="block text-xs font-bold text-slate-600">Association ID
          <input className={input} value={associationId} onChange={(e) => setAssociationId(e.target.value.trim())} />
        </label>
      )}
      {!associationId && <p className="text-sm font-semibold text-slate-500">No association selected.</p>}
      {associationId && (
        <>
          <LadderEditor title="Coach accreditation levels" kind="coach" associationId={associationId} />
          <LadderEditor title="Umpire levels" kind="umpire" associationId={associationId} onSaved={load} />

          <section className="space-y-3 rounded-2xl border-2 border-slate-200 bg-white p-5">
            <h2 className="text-sm font-black uppercase tracking-wide text-slate-700">Minimum umpire level</h2>
            <p className="text-xs font-semibold text-slate-500">Leave division or match type blank to cover all. The most specific rule applies, so a finals rule for one division beats a general finals rule. With no matching rule, any official may be appointed.</p>
            {rules.map((r, i) => (
              <div key={i} className="grid gap-2 md:grid-cols-5">
                <select className={input} value={r.seasonCompetitionId ?? ""} onChange={(e) => setRule(i, { seasonCompetitionId: e.target.value || undefined })}>
                  <option value="">Every division</option>
                  {divisions.map((d) => <option key={d.key} value={d.key}>{d.label}</option>)}
                </select>
                <select className={input} value={r.matchLevel ?? ""} onChange={(e) => setRule(i, { matchLevel: e.target.value || undefined })}>
                  <option value="">Every match type</option>
                  {matchLevels.map((m) => <option key={m.key} value={m.key}>{m.label}</option>)}
                </select>
                <select className={input} value={r.umpireGroup ?? ""} onChange={(e) => setRule(i, { umpireGroup: e.target.value || undefined })}>
                  <option value="">Umpires and technical</option>
                  <option value="umpire">Umpires</option>
                  <option value="technical">Technical officials</option>
                </select>
                <select className={input} value={r.minLevelKey} onChange={(e) => setRule(i, { minLevelKey: e.target.value })}>
                  {ladder.map((l) => <option key={l.key} value={l.key}>At least {l.label}</option>)}
                </select>
                <button onClick={() => setRules((rs) => rs.filter((_, j) => j !== i))} className={`${btn} bg-red-50 text-red-700`}>Remove</button>
              </div>
            ))}
            <div className="flex items-center gap-2">
              <button onClick={() => setRules((rs) => [...rs, { minLevelKey: ladder[0]?.key ?? "" }])} className={`${btn} bg-slate-100 text-slate-700`}>Add rule</button>
              <button onClick={save} className={`${btn} bg-[var(--brand-frame,#06054e)] text-white`}>Save rules</button>
              {msg && <span className="text-xs font-bold text-emerald-700">{msg}</span>}
              {err && <span className="text-xs font-bold text-red-700">{err}</span>}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
