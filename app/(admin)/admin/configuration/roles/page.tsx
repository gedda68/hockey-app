"use client";

// Roles & access: the club's (or association's) own roles matrix. Starts from the standard list; change what each
// role can see and do, add roles of your own, or retire ones you don't use. Appointments, terms and approvals use this.

import { askConfirm } from "@/lib/ui/dialogs";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import PageHeader from "@/components/admin/PageHeader";
import TypeaheadSelect from "@/components/ui/TypeaheadSelect";
import { useAuth } from "@/lib/auth/AuthContext";

type Code = "-" | "V" | "O" | "R" | "E" | "A";
interface Area { key: string; label: string }
interface Role { details?: Record<string, string>; scopeChanged?: boolean; key: string; name: string; category: string; level: number; scope: string; blueCardRequired: boolean; access: Record<string, Code>; custom: boolean; retired: boolean; changedAreas: string[] }
interface Data { orgType: string; orgId: string; areas: Area[]; roles: Role[]; edited: number }

const LEVELS: { code: Code; rank: number; label: string; help: string }[] = [
  { code: "V", rank: 1, label: "Public view", help: "Sees what is public" },
  { code: "O", rank: 2, label: "Own records", help: "Sees and edits only their own records" },
  { code: "R", rank: 3, label: "Read", help: "Sees everything in this area within their scope" },
  { code: "E", rank: 4, label: "Add / edit", help: "Can add and change records" },
  { code: "A", rank: 5, label: "Admin", help: "Can also approve, delete and assign" },
];
const RANK: Record<Code, number> = { "-": 0, V: 1, O: 2, R: 3, E: 4, A: 5 };
const BADGE: Record<Code, string> = {
  "-": "bg-slate-100 text-slate-400 hover:bg-slate-200", V: "bg-sky-100 text-sky-800 hover:bg-sky-200", O: "bg-teal-100 text-teal-800 hover:bg-teal-200",
  R: "bg-blue-200 text-blue-900 hover:bg-blue-300", E: "bg-amber-200 text-amber-900 hover:bg-amber-300", A: "bg-rose-300 text-rose-950 hover:bg-rose-400",
};
const SCOPES = [
  ["club", "Whole club"], ["team", "Own team(s)"], ["ageGroup", "Age group / program"], ["assignedMatches", "Assigned matches"],
  ["self", "Self only"], ["selfChildren", "Self and children"], ["association", "Whole association"], ["repSquad", "Rep squad"], ["public", "Public"],
];

function Roles() {
  const { user } = useAuth();
  const qs = useSearchParams();
  const [orgKey, setOrgKey] = useState(qs.get("clubId") ?? "");
  const [orgs, setOrgs] = useState<{ value: string; label: string }[]>([]);
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [showRetired, setShowRetired] = useState(false);
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<{ roleKey: string; area: string } | null>(null);
  useEffect(() => { const k = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(null); }; window.addEventListener("keydown", k); return () => window.removeEventListener("keydown", k); }, []);
  const [form, setForm] = useState({ name: "", category: "", copyFrom: "", scope: "club", level: 3, blueCardRequired: false });

  useEffect(() => { if (!orgKey && user) setOrgKey(user.clubId || user.clubSlug || user.associationId || ""); }, [user, orgKey]);
  useEffect(() => {
    if (!user || user.clubId || user.clubSlug) return;
    fetch("/api/admin/clubs?limit=500").then((r) => r.json()).then((j) => {
      const rows = (Array.isArray(j) ? j : j.clubs ?? []) as { id: string; name: string }[];
      setOrgs([...(user.associationId ? [{ value: user.associationId, label: "My association" }] : []), ...rows.map((c) => ({ value: c.id, label: c.name }))]);
    }).catch(() => {});
  }, [user]);

  const url = orgKey ? `/api/admin/clubs/${encodeURIComponent(orgKey)}/role-matrix` : "";
  const load = useCallback(async () => {
    if (!url) return;
    setError("");
    const r = await fetch(url);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error || "Couldn't load the roles."); return; }
    setData(j);
  }, [url]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [url]);

  async function send(body: Record<string, unknown>, ok?: string) {
    setBusy(true);
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(j.error || "Couldn't save."); return false; }
      setData(j);
      if (ok) toast.success(ok);
      return true;
    } finally { setBusy(false); }
  }

  const grouped = useMemo(() => {
    const m = new Map<string, Role[]>();
    for (const r of data?.roles ?? []) { if (r.retired && !showRetired) continue; m.set(r.category, [...(m.get(r.category) ?? []), r]); }
    return [...m.entries()];
  }, [data, showRetired]);
  const categories = useMemo(() => [...new Set((data?.roles ?? []).map((r) => r.category))], [data]);

  return (
    <div className="mx-auto max-w-[1400px] space-y-4 p-4 sm:p-6">
      <PageHeader eyebrow="Configuration" title="Membership roles" subtitle="Every role with its scope and what it can see and do. Open a role for its full responsibilities. These settings decide the pages, menus and decisions each role gets." />
      {orgs.length > 0 && <div className="max-w-sm"><TypeaheadSelect value={orgKey} onChange={setOrgKey} options={orgs} placeholder="Choose a club or association" /></div>}
      {error && <p className="rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {data && (
        <>
          <div className="flex flex-wrap items-center gap-3 text-sm text-slate-600">
            <span>{data.roles.filter((r) => !r.retired).length} roles in use{data.edited ? `, ${data.edited} changed from the standard list` : ""}.</span>
            <label className="flex items-center gap-1"><input type="checkbox" checked={showRetired} onChange={(e) => setShowRetired(e.target.checked)} /> Show retired roles</label>
            <button className="ml-auto rounded bg-slate-900 px-3 py-1.5 text-white" onClick={() => setAdding((v) => !v)}>{adding ? "Cancel" : "Add a role"}</button>
          </div>
          <p className="text-xs text-slate-500">The choices offered on registration forms (Player, Coach and so on) are a separate list: <Link className="underline" href={`/admin/categories?list=membershipRole&clubId=${encodeURIComponent(orgKey)}`}>registration role choices</Link>.</p>
          <p className="text-xs text-slate-500">Click a cell to tick what the role needs in that area. · none · V public view · O own records · R read · E add and edit · A admin, approve and delete. Where a role is limited to own team(s) or assigned matches, the access applies only to those. People who already hold a retired role keep it until it ends.</p>

          {adding && (
            <form className="grid gap-2 rounded-xl border border-slate-200 bg-white p-3 sm:grid-cols-3" onSubmit={async (e) => { e.preventDefault(); if (await send({ action: "add", ...form, category: form.category || undefined, copyFrom: form.copyFrom || undefined }, "Role added")) { setAdding(false); setForm({ ...form, name: "" }); } }}>
              <input className="rounded border px-2 py-1.5" placeholder="Role name (e.g. Social Media Volunteer)" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} required />
              <select className="rounded border px-2 py-1.5" value={form.copyFrom} onChange={(e) => { const r = data.roles.find((x) => x.key === e.target.value); setForm({ ...form, copyFrom: e.target.value, ...(r ? { category: r.category, scope: r.scope, level: r.level, blueCardRequired: r.blueCardRequired } : {}) }); }}>
                <option value="">Start with no access</option>
                {data.roles.filter((r) => !r.retired).map((r) => <option key={r.key} value={r.key}>Copy access from {r.name}</option>)}
              </select>
              <input className="rounded border px-2 py-1.5" list="role-cats" placeholder="Category" value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })} />
              <datalist id="role-cats">{categories.map((c) => <option key={c} value={c} />)}</datalist>
              <select className="rounded border px-2 py-1.5" value={form.scope} onChange={(e) => setForm({ ...form, scope: e.target.value })}>{SCOPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}</select>
              <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.blueCardRequired} onChange={(e) => setForm({ ...form, blueCardRequired: e.target.checked })} /> Needs a Blue Card / WWCC (works with juniors)</label>
              <button disabled={busy} className="rounded bg-emerald-600 px-3 py-1.5 text-white disabled:opacity-50">Add role</button>
            </form>
          )}

          <div className="overflow-x-auto rounded-xl border border-slate-200 bg-white pb-44">
            <table className="min-w-full text-xs">
              <thead className="sticky top-0 bg-slate-50">
                <tr>
                  <th className="sticky left-0 z-10 min-w-[220px] bg-slate-50 p-2 text-left">Role</th>
                  <th className="min-w-[150px] p-2 text-left font-medium text-slate-600">Scope</th>
                  {data.areas.map((a) => <th key={a.key} className="min-w-[88px] p-2 text-left font-medium text-slate-600">{a.label}</th>)}
                  <th className="p-2" />
                </tr>
              </thead>
              <tbody>
                {grouped.map(([cat, roles]) => (
                  <FragmentRows key={cat} cat={cat} cols={data.areas.length + 3}>
                    {roles.map((r) => (
                      <tr key={r.key} className={`border-t ${r.retired ? "opacity-50" : ""}`}>
                        <td className="sticky left-0 z-10 bg-white p-2">
                          <Link
                            href={`/admin/configuration/roles/${encodeURIComponent(r.key)}?clubId=${encodeURIComponent(orgKey)}`}
                            className="flex items-center justify-between gap-3 rounded-xl border border-slate-300 bg-white px-3 py-2 shadow-sm transition hover:border-slate-900 hover:bg-slate-900 hover:text-white group"
                          >
                            <span>
                              <span className="block font-semibold">{r.name}{r.custom && <span className="ml-1 rounded bg-violet-100 px-1 text-[10px] font-normal text-violet-700">yours</span>}{r.retired && <span className="ml-1 rounded bg-slate-200 px-1 text-[10px] font-normal text-slate-700">retired</span>}</span>
                              <span className="block text-[11px] font-normal text-slate-500 group-hover:text-slate-300">{r.category}{r.blueCardRequired ? " · Blue Card" : ""}</span>
                            </span>
                            <span aria-hidden="true" className="text-lg">›</span>
                          </Link>
                        </td>
                        <td className={`p-1 ${r.scopeChanged ? "bg-amber-50" : ""}`}>
                          <select disabled={busy || r.retired} className="w-full rounded border border-slate-200 bg-transparent px-1 py-1" value={r.scope} onChange={(e) => send({ action: "setScope", roleKey: r.key, scope: e.target.value })}>
                            {SCOPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
                          </select>
                        </td>
                        {data.areas.map((a) => (
                          <td key={a.key} className={`relative p-1 text-center ${r.changedAreas.includes(a.key) ? "bg-amber-50" : ""}`}>
                            <button
                              type="button"
                              disabled={busy || r.retired}
                              onClick={() => setOpen(open?.roleKey === r.key && open.area === a.key ? null : { roleKey: r.key, area: a.key })}
                              aria-label={`${r.name}, ${a.label}: ${LEVELS.find((l) => l.code === (r.access[a.key] ?? "-"))?.label ?? "No access"}. Change`}
                              className={`h-7 w-9 rounded-md text-xs font-bold ${BADGE[r.access[a.key] ?? "-"]} disabled:cursor-not-allowed`}
                            >{(r.access[a.key] ?? "-") === "-" ? "·" : r.access[a.key]}</button>
                            {open?.roleKey === r.key && open.area === a.key && (
                              <div role="dialog" aria-label={`${r.name}: ${a.label}`} className="absolute left-1/2 top-full z-30 mt-1 w-44 -translate-x-1/2 rounded-lg border border-slate-200 bg-white p-2 text-left text-xs shadow-lg">
                                <div className="mb-1 font-semibold text-slate-700">{a.label}</div>
                                {LEVELS.map((l, i) => {
                                  const rank = RANK[(r.access[a.key] ?? "-") as Code];
                                  const checked = rank >= l.rank;
                                  return (
                                    <label key={l.code} className="flex cursor-pointer items-center gap-2 py-0.5" title={l.help}>
                                      <input type="checkbox" checked={checked} className="h-4 w-4 accent-emerald-600" onChange={() => { const next: Code = checked ? (i === 0 ? "-" : LEVELS[i - 1].code) : l.code; void send({ action: "setAccess", roleKey: r.key, access: { [a.key]: next } }); }} />
                                      {l.label}
                                    </label>
                                  );
                                })}
                                <button type="button" className="mt-1 text-slate-500 underline" onClick={() => setOpen(null)}>Done</button>
                              </div>
                            )}
                          </td>
                        ))}
                        <td className="whitespace-nowrap p-2 text-right">
                          {r.changedAreas.length > 0 && !r.custom && <button className="mr-2 text-slate-600 underline" onClick={() => send({ action: "reset", roleKey: r.key }, "Back to the standard access")}>Reset</button>}
                          {r.retired ? <button className="text-emerald-700 underline" onClick={() => send({ action: "restore", roleKey: r.key }, "Role restored")}>Restore</button>
                            : <button className="text-red-700 underline" onClick={() => send({ action: "retire", roleKey: r.key }, "Role retired")}>Retire</button>}
                          {r.custom && <button className="ml-2 text-red-700 underline" onClick={async () => { if ((await askConfirm(`Delete ${r.name}? Only do this if nobody holds it.`))) void send({ action: "remove", roleKey: r.key }, "Role deleted"); }}>Delete</button>}
                        </td>
                      </tr>
                    ))}
                  </FragmentRows>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </div>
  );
}

function FragmentRows({ cat, cols, children }: { cat: string; cols: number; children: React.ReactNode }) {
  return (<><tr><td colSpan={cols} className="sticky left-0 bg-slate-100 px-2 py-1 text-[11px] font-semibold uppercase tracking-wide text-slate-600">{cat}</td></tr>{children}</>);
}

export default function RolesPage() {
  return <Suspense fallback={<p className="p-6 text-sm text-slate-500">Loading…</p>}><Roles /></Suspense>;
}
