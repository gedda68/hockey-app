"use client";

// One role in full: scope, written responsibilities and the access it grants. What is set here decides the pages,
// menus and decisions the role gets for this club (or association).

import { Suspense, useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useSearchParams } from "next/navigation";
import { toast } from "sonner";
import PageHeader from "@/components/admin/PageHeader";
import { useAuth } from "@/lib/auth/AuthContext";
import { ROLE_DETAIL_FIELDS } from "@/lib/access/roleDetails";

type Code = "-" | "V" | "O" | "R" | "E" | "A";
interface Area { key: string; label: string }
interface Role { key: string; name: string; category: string; level: number; scope: string; blueCardRequired: boolean; access: Record<string, Code>; custom: boolean; retired: boolean; changedAreas: string[]; details?: Record<string, string>; scopeChanged?: boolean }
interface Data { areas: Area[]; roles: Role[] }

const CODES: { v: Code; label: string }[] = [
  { v: "-", label: "— Hidden" }, { v: "V", label: "V View public" }, { v: "O", label: "O Own records" },
  { v: "R", label: "R Read" }, { v: "E", label: "E Edit" }, { v: "A", label: "A Admin / approve" },
];
const SCOPES = [
  ["club", "Whole club"], ["team", "Own team(s)"], ["ageGroup", "Age group / program"], ["assignedMatches", "Assigned matches"],
  ["self", "Self only"], ["selfChildren", "Self and children"], ["association", "Whole association"], ["repSquad", "Rep squad"], ["public", "Public"],
];

function RoleView() {
  const { roleKey } = useParams<{ roleKey: string }>();
  const key = decodeURIComponent(roleKey);
  const { user } = useAuth();
  const qs = useSearchParams();
  const orgKey = qs.get("clubId") || user?.clubId || user?.clubSlug || user?.associationId || "";
  const [data, setData] = useState<Data | null>(null);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const url = orgKey ? `/api/admin/clubs/${encodeURIComponent(orgKey)}/role-matrix` : "";

  const load = useCallback(async () => {
    if (!url) return;
    const r = await fetch(url);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error || "Couldn't load the role."); return; }
    setData(j);
    setDraft(null);
  }, [url]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [url]);

  async function send(body: Record<string, unknown>, ok?: string) {
    setBusy(true);
    try {
      const r = await fetch(url, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) { toast.error(j.error || "Couldn't save."); return; }
      setData(j); setDraft(null);
      if (ok) toast.success(ok);
    } finally { setBusy(false); }
  }

  const role = data?.roles.find((r) => r.key === key);
  const back = `/admin/configuration/roles${orgKey ? `?clubId=${encodeURIComponent(orgKey)}` : ""}`;
  const text = draft ?? role?.details ?? {};

  return (
    <div className="mx-auto max-w-4xl space-y-5 p-4 sm:p-6">
      <PageHeader eyebrow="Membership roles" title={role?.name ?? "Role"} subtitle={role ? `${role.category}${role.retired ? " · retired" : ""}${role.custom ? " · added by your club" : ""}` : undefined} detail={<Link className="underline" href={back}>← All roles</Link>} />
      {error && <p className="rounded bg-red-50 p-3 text-sm text-red-700">{error}</p>}
      {data && !role && <p className="text-sm text-slate-600">That role isn&apos;t in this list.</p>}
      {role && (
        <>
          <section className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 sm:grid-cols-3">
            <label className="text-sm"><span className="mb-1 block text-xs font-semibold uppercase text-slate-500">Scope</span>
              <select disabled={busy || role.retired} className={`w-full rounded border px-2 py-1.5 ${role.scopeChanged ? "bg-amber-50" : ""}`} value={role.scope} onChange={(e) => send({ action: "setScope", roleKey: role.key, scope: e.target.value })}>
                {SCOPES.map(([v, l]) => <option key={v} value={v}>{l}</option>)}
              </select>
              <span className="mt-1 block text-xs text-slate-500">Own team(s) and similar scopes limit the role to the teams, groups or matches it is assigned.</span>
            </label>
            <label className="text-sm"><span className="mb-1 block text-xs font-semibold uppercase text-slate-500">Level (1–6)</span>
              <input type="number" min={1} max={6} disabled={busy || role.retired} className="w-full rounded border px-2 py-1.5" defaultValue={role.level} onBlur={(e) => { const n = Number(e.target.value); if (n !== role.level && n >= 1 && n <= 6) void send({ action: "setScope", roleKey: role.key, scope: role.scope, level: n }); }} />
              <span className="mt-1 block text-xs text-slate-500">Nobody can appoint a role above their own level.</span>
            </label>
            <div className="text-sm"><span className="mb-1 block text-xs font-semibold uppercase text-slate-500">Blue Card / WWCC</span>{role.blueCardRequired ? "Required before the role becomes active (works with juniors)." : "Not required."}</div>
          </section>

          <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-500">Responsibilities and limits</h2>
            {ROLE_DETAIL_FIELDS.map((f) => (
              <label key={f.key} className="block text-sm">
                <span className="mb-1 block font-semibold text-slate-800">{f.label}</span>
                <textarea rows={f.key === "description" ? 2 : 3} disabled={role.retired} className="w-full rounded border px-2 py-1.5" value={text[f.key] ?? ""} placeholder={f.help} onChange={(e) => setDraft({ ...text, [f.key]: e.target.value })} />
              </label>
            ))}
            <button disabled={busy || !draft} className="rounded bg-slate-900 px-4 py-2 text-sm text-white disabled:opacity-40" onClick={() => send({ action: "setDetails", roleKey: role.key, details: draft }, "Saved")}>Save wording</button>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-4">
            <h2 className="mb-1 text-sm font-semibold uppercase tracking-wide text-slate-500">Access (menus, pages and decisions)</h2>
            <p className="mb-3 text-xs text-slate-500">— hidden · V view public · O own records · R read · E add and edit · A admin, approve and delete. Changed areas are shaded.</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {data!.areas.map((a) => (
                <label key={a.key} className={`flex items-center justify-between gap-2 rounded px-2 py-1 text-sm ${role.changedAreas.includes(a.key) ? "bg-amber-50" : ""}`}>
                  <span>{a.label}</span>
                  <select disabled={busy || role.retired} className="rounded border px-1 py-1 text-xs" value={role.access[a.key] ?? "-"} onChange={(e) => send({ action: "setAccess", roleKey: role.key, access: { [a.key]: e.target.value } })}>
                    {CODES.map((c) => <option key={c.v} value={c.v}>{c.label}</option>)}
                  </select>
                </label>
              ))}
            </div>
          </section>

          <div className="flex flex-wrap gap-3 text-sm">
            {(role.changedAreas.length > 0 || role.scopeChanged || !role.custom) && !role.custom && <button className="underline" onClick={() => send({ action: "reset", roleKey: role.key }, "Back to the standard role")}>Reset to the standard role</button>}
            {role.retired ? <button className="text-emerald-700 underline" onClick={() => send({ action: "restore", roleKey: role.key }, "Role restored")}>Restore this role</button>
              : <button className="text-red-700 underline" onClick={() => send({ action: "retire", roleKey: role.key }, "Role retired")}>Retire this role</button>}
          </div>
        </>
      )}
    </div>
  );
}

export default function RolePage() { return <Suspense fallback={<p className="p-6 text-sm text-slate-500">Loading…</p>}><RoleView /></Suspense>; }
