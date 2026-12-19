// The association's register of technical officials, with the roles each person holds, and the role list itself.
"use client";

import { askConfirm } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Plus, Trash2 } from "lucide-react";

interface Role { key: string; label: string }
interface Entry { registerId: string; memberId: string; displayName: string; roleKeys: string[] }
interface Person { memberId: string; name: string }

const card = "rounded-2xl border-2 border-slate-100 bg-white p-5 shadow-sm";
const inputCls = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-teal-400";

export default function TechnicalRegisterPanel({ associationId }: { associationId: string }) {
  const base = `/api/admin/associations/${encodeURIComponent(associationId)}/technical-register`;
  const [roles, setRoles] = useState<Role[]>([]);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Person[]>([]);
  const [who, setWho] = useState<Person | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [editing, setEditing] = useState(false);
  const [roleDraft, setRoleDraft] = useState("");
  const [busy, setBusy] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const load = useCallback(async () => {
    const r = await fetch(base, { credentials: "include" }).catch(() => null);
    if (!r?.ok) { setEntries([]); return; }
    const j = await r.json();
    setRoles(j.roles ?? []); setEntries(j.entries ?? []);
  }, [base]);
  useEffect(() => { void load(); }, [load]);

  useEffect(() => {
    if (timer.current) clearTimeout(timer.current);
    if (who || q.trim().length < 2) { setFound([]); return; }
    timer.current = setTimeout(async () => {
      const r = await fetch(`${base}/people?q=${encodeURIComponent(q.trim())}`, { credentials: "include" }).catch(() => null);
      setFound(r?.ok ? (await r.json()).people ?? [] : []);
    }, 250);
    return () => { if (timer.current) clearTimeout(timer.current); };
  }, [q, who, base]);

  const labelOf = (k: string) => roles.find((r) => r.key === k)?.label ?? k;
  const toggle = (k: string) => setPicked((p) => (p.includes(k) ? p.filter((x) => x !== k) : [...p, k]));

  const save = async (memberId: string, roleKeys: string[]) => {
    setBusy(true);
    try {
      const r = await fetch(base, { method: "POST", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ memberId, roleKeys }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Could not save");
      toast.success("Saved");
      setWho(null); setQ(""); setPicked([]);
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not save"); } finally { setBusy(false); }
  };

  const remove = async (e: Entry) => {
    if (!(await askConfirm(`Take ${e.displayName} off the technical officials register?`))) return;
    const r = await fetch(`${base}?registerId=${encodeURIComponent(e.registerId)}`, { method: "DELETE", credentials: "include" });
    if (r.ok) { toast.success("Removed"); await load(); } else toast.error("Could not remove");
  };

  const saveRoles = async (next: Role[]) => {
    setBusy(true);
    try {
      const r = await fetch(`${base}/roles`, { method: "PUT", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ roles: next }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Could not save roles");
      setRoles(j.roles); setRoleDraft(""); toast.success("Roles saved");
    } catch (e) { toast.error(e instanceof Error ? e.message : "Could not save roles"); } finally { setBusy(false); }
  };

  return (
    <div className="space-y-6">
      <section className={card}>
        <h2 className="text-xs font-black uppercase tracking-widest text-slate-400">Add or change a technical official</h2>
        <div className="mt-3 grid gap-4 lg:grid-cols-2">
          <div className="relative">
            <label className="text-xs font-black uppercase text-slate-500" htmlFor="tech-person">Person</label>
            {who ? (
              <div className="mt-1 flex items-center justify-between rounded-xl bg-teal-50 px-3 py-2 text-sm font-black text-teal-800">{who.name}<button type="button" className="text-xs font-bold underline" onClick={() => { setWho(null); setQ(""); }}>Change</button></div>
            ) : (
              <>
                <input id="tech-person" className={`${inputCls} mt-1`} placeholder="Start typing a name…" value={q} onChange={(e) => setQ(e.target.value)} autoComplete="off" />
                {found.length > 0 && (
                  <ul className="absolute z-10 mt-1 w-full overflow-hidden rounded-xl border border-slate-200 bg-white shadow-lg">
                    {found.map((p) => <li key={p.memberId}><button type="button" className="block w-full px-3 py-2 text-left text-sm font-semibold hover:bg-slate-50" onClick={() => { setWho(p); setFound([]); const ex = entries?.find((e) => e.memberId === p.memberId); setPicked(ex?.roleKeys ?? []); }}>{p.name}</button></li>)}
                  </ul>
                )}
              </>
            )}
          </div>
          <fieldset>
            <legend className="text-xs font-black uppercase text-slate-500">Roles</legend>
            <div className="mt-1 flex flex-wrap gap-2">
              {roles.map((r) => (
                <label key={r.key} className={`cursor-pointer rounded-full px-3 py-1.5 text-xs font-bold ring-1 ${picked.includes(r.key) ? "bg-[var(--brand-frame,#06054e)] text-white ring-transparent" : "bg-white text-slate-600 ring-slate-300"}`}>
                  <input type="checkbox" className="sr-only" checked={picked.includes(r.key)} onChange={() => toggle(r.key)} />{r.label}
                </label>
              ))}
            </div>
          </fieldset>
        </div>
        <button type="button" disabled={!who || !picked.length || busy} onClick={() => who && void save(who.memberId, picked)} className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[var(--brand-frame,#06054e)] px-5 py-2.5 text-sm font-black text-white disabled:opacity-40"><Plus size={16} /> Save to register</button>
      </section>

      <section className={card}>
        <h2 className="text-xs font-black uppercase tracking-widest text-slate-400">Technical officials{entries ? ` (${entries.length})` : ""}</h2>
        {entries === null ? <div className="mt-3 h-24 animate-pulse rounded-xl bg-slate-100" /> : entries.length === 0 ? (
          <p className="mt-3 text-sm font-semibold text-slate-400">No one is on the technical officials register yet.</p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100">
            {entries.map((e) => (
              <li key={e.registerId} className="flex flex-wrap items-center gap-3 py-3">
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-black text-slate-800">{e.displayName}</p>
                  <p className="mt-1 flex flex-wrap gap-1.5">{e.roleKeys.map((k) => <span key={k} className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-bold text-slate-600">{labelOf(k)}</span>)}</p>
                </div>
                <button type="button" className="text-xs font-bold text-slate-500 underline" onClick={() => { setWho({ memberId: e.memberId, name: e.displayName }); setPicked(e.roleKeys); window.scrollTo({ top: 0, behavior: "smooth" }); }}>Change roles</button>
                <button type="button" aria-label={`Remove ${e.displayName}`} className="rounded-lg p-2 text-slate-400 hover:bg-red-50 hover:text-red-600" onClick={() => void remove(e)}><Trash2 size={16} /></button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className={card}>
        <div className="flex items-center justify-between">
          <h2 className="text-xs font-black uppercase tracking-widest text-slate-400">Roles this association uses</h2>
          <button type="button" className="text-xs font-bold text-slate-500 underline" onClick={() => setEditing((v) => !v)}>{editing ? "Done" : "Edit the list"}</button>
        </div>
        <ul className="mt-3 flex flex-wrap gap-2">
          {roles.map((r) => (
            <li key={r.key} className="inline-flex items-center gap-1.5 rounded-full bg-slate-100 px-3 py-1 text-xs font-bold text-slate-700">
              {r.label}
              {editing && <button type="button" aria-label={`Remove role ${r.label}`} disabled={busy} className="text-slate-400 hover:text-red-600" onClick={() => void saveRoles(roles.filter((x) => x.key !== r.key))}>×</button>}
            </li>
          ))}
        </ul>
        {editing && (
          <div className="mt-3 flex gap-2">
            <input className={inputCls} placeholder="New role, for example Video Referee" value={roleDraft} onChange={(e) => setRoleDraft(e.target.value)} />
            <button type="button" disabled={busy || !roleDraft.trim()} className="rounded-xl bg-slate-800 px-4 py-2 text-sm font-black text-white disabled:opacity-40" onClick={() => void saveRoles([...roles, { key: "", label: roleDraft }])}>Add role</button>
          </div>
        )}
      </section>
    </div>
  );
}
