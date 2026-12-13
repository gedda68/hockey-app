// Squads with cuts. Associations narrow a big squad through trial rounds to the tournament squad; clubs keep a training squad
// and pick their teams from it each week. Every size limit is chosen by the person setting the squad up.
"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Loader2 } from "lucide-react";
import { useAuth } from "@/lib/auth/AuthContext";
import PageHeader from "@/components/admin/PageHeader";
import { current, cutAt, type Pool } from "@/lib/squads/rules";

interface Found { memberId: string; name: string; dateOfBirth: string | null; financial: boolean }
const btn = "rounded-xl px-4 py-2 text-sm font-black disabled:opacity-50";
const field = "w-full rounded-xl border-2 border-slate-200 bg-white p-2.5 text-sm font-semibold";
const AGE_GROUPS = ["Under 12", "Under 14", "Under 16", "Under 18", "Open", "Masters 40", "Masters 50"];
const monday = () => { const d = new Date(); d.setDate(d.getDate() - ((d.getDay() + 6) % 7)); return d.toISOString().slice(0, 10); };

export default function SquadsPage() {
  const { user } = useAuth();
  const scope = useMemo(() => (user?.clubId ? { type: "club", id: user.clubId } : user?.associationId ? { type: "association", id: user.associationId } : null), [user]);
  const [pools, setPools] = useState<Pool[] | null>(null);
  const [sel, setSel] = useState<string>("");
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [busy, setBusy] = useState(false);
  // create
  const [nf, setNf] = useState({ name: "", purpose: "rep", season: String(new Date().getFullYear() + 1), ageGroup: "", gender: "", maxSize: "" });
  // work on the open squad
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Found[]>([]);
  const [chosen, setChosen] = useState<Set<string>>(new Set());
  const [stage, setStage] = useState({ name: "", kind: "cut", maxSize: "" });
  const [pick, setPick] = useState({ teamName: "", weekOf: monday(), maxSize: "" });

  const base = scope ? `scopeType=${scope.type}&scopeId=${encodeURIComponent(scope.id)}` : "";
  const load = useCallback(async () => {
    if (!base) return;
    const r = await fetch(`/api/admin/squad-pools?${base}`, { credentials: "include" });
    const d = await r.json().catch(() => ({}));
    setPools(r.ok ? d.pools : []);
    if (!r.ok) setMsg({ ok: false, text: d.error || "Couldn't load squads" });
  }, [base]);
  useEffect(() => { void load(); }, [load]);

  const pool = pools?.find((p) => p.poolId === sel) ?? null;
  const st = pool ? current(pool) : null;
  const names = useMemo(() => new Map((pool?.players ?? []).map((p) => [p.memberId, p])), [pool]);

  async function send(url: string, method: string, body: unknown, done: string) {
    setBusy(true); setMsg(null);
    try {
      const r = await fetch(url, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const d = await r.json().catch(() => ({}));
      const rej = Array.isArray(d.rejected) && d.rejected.length ? ` Not added: ${d.rejected.map((x: { name: string; reason: string }) => `${x.name} (${x.reason})`).join("; ")}` : "";
      setMsg({ ok: r.ok, text: r.ok ? done + rej : (d.error || "That didn't work.") + rej });
      if (r.ok) { setChosen(new Set()); await load(); if (d.pool?.poolId) setSel(d.pool.poolId); }
      return r.ok;
    } finally { setBusy(false); }
  }
  const act = (body: Record<string, unknown>, done: string) => pool && send(`/api/admin/squad-pools/${pool.poolId}`, "PATCH", body, done);
  const toggle = (id: string) => setChosen((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });

  async function search() {
    if (!base || q.trim().length < 2) return;
    const r = await fetch(`/api/admin/squad-pools?${base}&find=${encodeURIComponent(q.trim())}`, { credentials: "include" });
    const d = await r.json().catch(() => ({}));
    setFound(r.ok ? d.members : []);
  }

  if (!scope) return <div className="p-6 text-sm font-semibold text-slate-500">Squads are managed by a club or an association.</div>;

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6">
      <PageHeader eyebrow="Selection" title="Squads" subtitle={scope.type === "association" ? "Name a squad for an age group, narrow it through trial rounds, and name the final tournament squad." : "Keep a training squad and pick your teams from it each week."} />
      {msg && <p role="status" className={`rounded-xl p-3 text-sm font-bold ${msg.ok ? "bg-emerald-50 text-emerald-800" : "bg-red-50 text-red-700"}`}>{msg.text}</p>}

      <section className="space-y-3 rounded-2xl border border-slate-200 bg-white p-5">
        <h2 className="text-lg font-black text-[var(--brand-ink,#06054e)]">Start a squad</h2>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="text-sm font-bold text-slate-700">Name<input className={field} value={nf.name} onChange={(e) => setNf({ ...nf, name: e.target.value })} placeholder={scope.type === "club" ? "Senior training squad" : "Under 16 Girls State squad"} /></label>
          <label className="text-sm font-bold text-slate-700">Kind
            <select className={field} value={nf.purpose} onChange={(e) => setNf({ ...nf, purpose: e.target.value })}>
              <option value="rep">Representative squad (cuts down to a final squad)</option>
              <option value="training">Training squad (teams picked each week)</option>
            </select>
          </label>
          <label className="text-sm font-bold text-slate-700">Season<input className={field} inputMode="numeric" value={nf.season} onChange={(e) => setNf({ ...nf, season: e.target.value })} /></label>
          <label className="text-sm font-bold text-slate-700">Biggest the squad can be <span className="font-semibold text-slate-400">(blank = no limit)</span><input className={field} inputMode="numeric" value={nf.maxSize} onChange={(e) => setNf({ ...nf, maxSize: e.target.value })} placeholder="e.g. 50" /></label>
          <label className="text-sm font-bold text-slate-700">Age group <span className="font-semibold text-slate-400">(optional)</span><input className={field} list="ages" value={nf.ageGroup} onChange={(e) => setNf({ ...nf, ageGroup: e.target.value })} /><datalist id="ages">{AGE_GROUPS.map((a) => <option key={a} value={a} />)}</datalist></label>
          <label className="text-sm font-bold text-slate-700">Gender <span className="font-semibold text-slate-400">(optional)</span>
            <select className={field} value={nf.gender} onChange={(e) => setNf({ ...nf, gender: e.target.value })}><option value="">Any</option><option value="female">Women / girls</option><option value="male">Men / boys</option></select>
          </label>
        </div>
        <button className={`${btn} bg-[var(--brand-ink,#06054e)] text-white`} disabled={busy || nf.name.trim().length < 3} onClick={async () => { if (await send("/api/admin/squad-pools", "POST", { ...nf, season: Number(nf.season), scopeType: scope.type, scopeId: scope.id }, "Squad started. Add players below.")) setNf({ ...nf, name: "" }); }}>Start squad</button>
      </section>

      {pools === null ? <div className="flex justify-center py-8"><Loader2 className="h-6 w-6 animate-spin text-slate-400" /></div> : (
        <section className="space-y-2">
          <h2 className="text-lg font-black text-[var(--brand-ink,#06054e)]">Your squads</h2>
          {pools.length === 0 && <p className="rounded-2xl border border-slate-200 bg-white p-5 text-sm font-semibold text-slate-500">No squads yet.</p>}
          <div className="flex flex-wrap gap-2">
            {pools.map((p) => <button key={p.poolId} onClick={() => setSel(p.poolId)} className={`rounded-xl border-2 px-4 py-2 text-sm font-black ${p.poolId === sel ? "border-slate-900 bg-slate-900 text-white" : "border-slate-200 bg-white text-slate-700"}`}>{p.name} <span className="font-semibold opacity-70">· {current(p).memberIds.length}</span></button>)}
          </div>
        </section>
      )}

      {pool && st && (
        <section className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-lg font-black text-slate-900">{pool.name} <span className="text-slate-400">{pool.season}{pool.ageGroup ? ` · ${pool.ageGroup}` : ""}</span></h2>
            {pool.status === "active" && <button className={`${btn} border-2 border-slate-300 text-slate-600`} disabled={busy} onClick={() => act({ action: "close" }, "Squad closed.")}>Close squad</button>}
          </div>

          <ol className="flex flex-wrap gap-2" aria-label="Stages">
            {pool.stages.map((s) => (
              <li key={s.index} className={`rounded-full px-3 py-1 text-xs font-black ${s.index === st.index ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-600"}`}>
                {s.name}: {s.memberIds.length}{s.maxSize !== null ? ` of ${s.maxSize}` : ""}{s.confirmedAt ? " ✓" : ""}{s.index > 0 && cutAt(pool, s.index).length ? ` (${cutAt(pool, s.index).length} cut)` : ""}
              </li>
            ))}
          </ol>

          {pool.status === "active" && !st.confirmedAt && (
            <div className="space-y-2 rounded-xl bg-slate-50 p-3">
              <p className="text-sm font-black text-slate-700">Add players</p>
              <div className="flex gap-2"><input className={field} value={q} onChange={(e) => setQ(e.target.value)} onKeyDown={(e) => e.key === "Enter" && void search()} placeholder="Name or member number" /><button className={`${btn} border-2 border-slate-300`} onClick={() => void search()}>Search</button></div>
              {found.map((f) => (
                <label key={f.memberId} className={`flex items-center gap-2 text-sm font-semibold ${f.financial ? "text-slate-700" : "text-slate-400"}`}>
                  <input type="checkbox" disabled={!f.financial} checked={chosen.has(f.memberId)} onChange={() => toggle(f.memberId)} /> {f.name} {f.financial ? "" : "(not financial this season)"}
                </label>
              ))}
              {found.length > 0 && <button className={`${btn} bg-[var(--brand-ink,#06054e)] text-white`} disabled={busy || chosen.size === 0} onClick={async () => { if (await act({ action: "add", memberIds: [...chosen] }, `${chosen.size} added.`)) setFound([]); }}>Add {chosen.size || ""} selected</button>}
            </div>
          )}

          <div>
            <p className="mb-1 text-sm font-black text-slate-700">{st.name}: {st.memberIds.length} {st.memberIds.length === 1 ? "player" : "players"}{st.maxSize !== null ? ` (limit ${st.maxSize})` : ""}</p>
            {st.memberIds.length === 0 ? <p className="text-sm font-semibold text-slate-500">Nobody yet.</p> : (
              <ul className="divide-y divide-slate-100">
                {st.memberIds.map((id) => {
                  const p = names.get(id);
                  return (
                    <li key={id} className="flex items-center gap-3 py-1.5 text-sm font-semibold">
                      <input type="checkbox" aria-label={`Select ${p?.name ?? id}`} checked={chosen.has(id)} onChange={() => toggle(id)} />
                      <span className="flex-1">{p?.name ?? id}</span>
                      <label className="flex items-center gap-1 text-xs font-black text-slate-500"><input type="checkbox" disabled={busy || pool.status === "closed"} checked={!!p?.keeper} onChange={(e) => void act({ action: "keeper", memberId: id, keeper: e.target.checked }, "Updated.")} /> Goalkeeper</label>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>

          {pool.status === "active" && (
            <div className="flex flex-wrap gap-2">
              {!st.confirmedAt && <button className={`${btn} bg-red-600 text-white`} disabled={busy || chosen.size === 0} onClick={() => act({ action: "cut", memberIds: [...chosen] }, `${chosen.size} cut from this stage.`)}>Cut {chosen.size || ""} selected</button>}
              {!st.confirmedAt && <button className={`${btn} bg-emerald-600 text-white`} disabled={busy} onClick={() => act({ action: "confirm" }, "Stage confirmed. Players have been told.")}>Confirm this stage</button>}
            </div>
          )}

          {pool.status === "active" && pool.purpose === "rep" && st.confirmedAt && st.kind !== "final" && (
            <div className="space-y-2 rounded-xl bg-slate-50 p-3">
              <p className="text-sm font-black text-slate-700">Next round</p>
              <div className="grid gap-2 sm:grid-cols-3">
                <input className={field} placeholder="Name (e.g. Trial 2)" value={stage.name} onChange={(e) => setStage({ ...stage, name: e.target.value })} />
                <select className={field} value={stage.kind} onChange={(e) => setStage({ ...stage, kind: e.target.value })}><option value="cut">Another trial round</option><option value="final">Final squad for the tournament (11 to 18)</option></select>
                <input className={field} inputMode="numeric" placeholder="Limit (blank = none)" value={stage.maxSize} onChange={(e) => setStage({ ...stage, maxSize: e.target.value })} />
              </div>
              <button className={`${btn} bg-[var(--brand-ink,#06054e)] text-white`} disabled={busy} onClick={() => act({ action: "stage", ...stage }, "Next round started with everyone still in.")}>Start next round</button>
            </div>
          )}

          {pool.purpose === "training" && pool.status === "active" && (
            <div className="space-y-2 rounded-xl bg-slate-50 p-3">
              <p className="text-sm font-black text-slate-700">Pick a team from the ticked players</p>
              <div className="grid gap-2 sm:grid-cols-3">
                <input className={field} placeholder="Team (e.g. Division 1)" value={pick.teamName} onChange={(e) => setPick({ ...pick, teamName: e.target.value })} />
                <input className={field} type="date" value={pick.weekOf} onChange={(e) => setPick({ ...pick, weekOf: e.target.value })} aria-label="Week starting" />
                <input className={field} inputMode="numeric" placeholder="Limit (default 18)" value={pick.maxSize} onChange={(e) => setPick({ ...pick, maxSize: e.target.value })} />
              </div>
              <button className={`${btn} bg-[var(--brand-ink,#06054e)] text-white`} disabled={busy || chosen.size === 0 || !pick.teamName.trim()} onClick={() => act({ action: "pick", ...pick, memberIds: [...chosen] }, "Team picked. Players have been told.")}>Pick team ({chosen.size})</button>
            </div>
          )}

          {pool.picks.length > 0 && (
            <div>
              <p className="mb-1 text-sm font-black text-slate-700">Teams picked</p>
              {[...pool.picks].sort((a, b) => b.weekOf.localeCompare(a.weekOf) || a.teamName.localeCompare(b.teamName)).map((k) => (
                <p key={k.pickId} className="text-sm font-semibold text-slate-600"><span className="font-black text-slate-800">{k.teamName}</span>, week of {k.weekOf}: {k.memberIds.map((id) => names.get(id)?.name ?? id).join(", ")}</p>
              ))}
            </div>
          )}
        </section>
      )}
    </div>
  );
}
