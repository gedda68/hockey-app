// app/(admin)/admin/accounts/page.tsx
// Logins & Access: the logins below you, what you may do to each, the clean-up lists (link, invite, leavers),
// the sign-in activity log, and the sign-in settings. Every action is checked and logged on the server.

"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { Check, Copy, KeyRound, Loader2, Search, ShieldAlert, UserCheck, UserMinus, UserPlus, X } from "lucide-react";
import PageBanner from "@/components/clubs/PageBanner";

type Kind = "user" | "member";
interface Actions { update: boolean; resetPassword: boolean; restrict: boolean; disable: boolean; delete: boolean; link: boolean; unlock: boolean; signOut: boolean; resetTwoStep?: boolean }
interface Row {
  kind: Kind; id: string; username: string; name: string; email: string; role: string; clubId: string | null; associationId: string | null;
  state: "active" | "restricted" | "disabled" | "deleted"; lastLogin: string | null; memberId: string | null; memberName: string | null; isSelf: boolean; actions: Actions; locked?: boolean; lockedUntil?: string | null; twoStep?: boolean;
}
interface MemberRow { memberId: string; objectId: string; name: string; email: string; clubId: string }
interface Report {
  staffOnly: { userId: string; username: string }[];
  membersWithoutLogin: MemberRow[]; needGuardian: MemberRow[];
  ambiguous: { userId: string; username: string; candidates: { memberId: string; objectId: string; name: string }[] }[];
  linkable: { userId: string; username: string; memberObjectId: string; memberId: string; memberName: string }[];
  leftStillActive: { kind: Kind; id: string; username: string; memberId: string; name: string }[];
  twoLogins: { memberId: string; memberObjectId: string; name: string; username: string; userUsername: string }[];
}
interface Settings { idleMinutes: number; juniorLoginAge: number; twoStepForAdmins?: boolean; sessionHours?: number; allowRemember?: boolean; rememberDays?: number }
interface EventRow { eventId: string; at: string; type: string; actor?: { username?: string; name?: string; role?: string; roles?: string[] }; target?: { username?: string; name?: string }; ip?: string; detail?: Record<string, unknown> }

const STATE_STYLE: Record<string, string> = {
  active: "bg-emerald-50 text-emerald-700 ring-emerald-200", restricted: "bg-amber-50 text-amber-700 ring-amber-200",
  disabled: "bg-slate-100 text-slate-600 ring-slate-200", deleted: "bg-rose-50 text-rose-600 ring-rose-200",
};
const STATE_LABEL: Record<string, string> = { active: "Active", restricted: "Restricted (view only)", disabled: "Disabled", deleted: "Removed" };
const EVENT_LABEL: Record<string, string> = {
  login: "Signed in", login_failed: "Failed sign-in", login_blocked: "Sign-in refused", logout: "Signed out", idle_logout: "Signed out (idle)",
  persona_switch: "Changed role", role_change: "Role changed", password_reset: "Password reset", password_changed: "Password changed",
  account_update: "Login edited", account_restrict: "Restricted", account_unrestrict: "Restriction removed", account_disable: "Disabled", account_enable: "Enabled",
  account_delete: "Removed", account_restore: "Restored", account_link: "Linked to member", account_unlink: "Unlinked", account_invite: "Login created for member",
  account_create: "Login created", settings_change: "Settings changed",
  account_locked: "Locked (too many wrong passwords)", account_unlock: "Unlocked", sessions_revoked: "Signed out everywhere", password_reset_requested: "Password reset requested",
  two_step_enabled: "Two-step verification turned on", two_step_disabled: "Two-step verification turned off", two_step_reset: "Two-step verification reset", backup_codes_regenerated: "New backup codes",
};
const btn = "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-bold shadow-sm transition disabled:opacity-50";
const btnLight = `${btn} border-slate-300 bg-white text-slate-700 hover:bg-slate-50`;
const btnDanger = `${btn} border-rose-200 bg-rose-50 text-rose-700 hover:bg-rose-100`;
const btnPrimary = `${btn} border-transparent bg-[var(--brand-frame,#06054e)] text-white hover:opacity-90`;
const input = "rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-sky-400";

const when = (v: string | null | undefined) => (v ? new Date(v).toLocaleString("en-AU", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" }) : "Never");

async function call(url: string, body?: unknown, method = "POST") {
  const res = await fetch(url, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || "Something went wrong");
  return data;
}

export default function AccountsPage() {
  const [tab, setTab] = useState<"logins" | "todo" | "activity" | "settings">("logins");
  const [rows, setRows] = useState<Row[]>([]);
  const [report, setReport] = useState<Report | null>(null);
  const [roles, setRoles] = useState<string[]>([]);
  const [me, setMe] = useState<{ role: string; canEditSettings: boolean } | null>(null);
  const [cover, setCover] = useState<{ active: number; withTwoStep: number } | null>(null);
  const [q, setQ] = useState("");
  const [showDeleted, setShowDeleted] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [busy, setBusy] = useState("");
  const [secret, setSecret] = useState<{ title: string; lines: { label: string; value: string }[] } | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [confirm, setConfirm] = useState<{ row: Row; action: string; label: string; needsReason?: boolean } | null>(null);

  const load = useCallback(async () => {
    try {
      const p = new URLSearchParams();
      if (q.trim()) p.set("q", q.trim());
      if (showDeleted) p.set("deleted", "1");
      const d = await call(`/api/admin/accounts?${p}`, undefined, "GET");
      setRows(d.accounts); setReport(d.report); setRoles(d.roles); setMe(d.me); setCover(d.superAdmins ?? null); setError("");
    } catch (e) { setError((e as Error).message); } finally { setLoading(false); }
  }, [q, showDeleted]);
  useEffect(() => { const t = setTimeout(load, q ? 250 : 0); return () => clearTimeout(t); }, [load, q]);

  const run = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    try { await fn(); await load(); } catch (e) { toast.error((e as Error).message); } finally { setBusy(""); }
  };

  const act = (row: Row, action: string, extra: Record<string, unknown> = {}) =>
    run(`${row.kind}:${row.id}:${action}`, async () => {
      const d = await call("/api/admin/accounts/action", { kind: row.kind, id: row.id, action, ...extra });
      if (action === "sign-out-everywhere" && row.isSelf) { window.location.assign("/login"); return; }
      if (d.tempPassword) setSecret({ title: `New password for ${row.name || row.username}`, lines: [{ label: "Username", value: row.username }, { label: "Temporary password", value: d.tempPassword }] });
      else toast.success("Done");
    });

  const todoCount = report ? report.linkable.length + report.ambiguous.length + report.leftStillActive.length + report.twoLogins.length + report.membersWithoutLogin.length : 0;

  return (
    <div className="mx-auto max-w-6xl space-y-5 p-4 sm:p-6">
      <PageBanner kicker="Administration" title="Logins & Access" subtitle="Manage the logins below you: reset passwords, restrict, disable or remove them, and keep every login tied to the right person." />
      {cover && cover.active < 2 && (
        <div role="alert" className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-900">
          <strong>Only one super admin can sign in.</strong> If you lose your phone and your backup codes you would be locked out of everything. Add a second super admin: create a login here with the role &ldquo;super-admin&rdquo; (a different person or a second account you keep safe) and have them set up 2-step verification. You can also run <code>npx tsx scripts/create-super-admin.ts --username=… --email=…</code> from the project folder.
        </div>
      )}
      {cover && cover.active >= 2 && cover.withTwoStep < cover.active && (
        <div role="status" className="rounded-xl border border-slate-300 bg-slate-50 p-4 text-sm text-slate-700">
          {cover.active - cover.withTwoStep} of {cover.active} super admins haven&rsquo;t set up 2-step verification yet.
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {([["logins", "Logins"], ["todo", `Clean-up${todoCount ? ` (${todoCount})` : ""}`], ["activity", "Activity"], ...(me?.canEditSettings ? [["settings", "Settings"]] : [])] as [string, string][]).map(([k, label]) => (
          <button key={k} onClick={() => setTab(k as typeof tab)} className={`rounded-full px-4 py-1.5 text-sm font-bold transition ${tab === k ? "bg-[var(--brand-frame,#06054e)] text-white" : "bg-white text-slate-600 ring-1 ring-slate-200 hover:bg-slate-50"}`}>{label}</button>
        ))}
      </div>

      {error && <p className="rounded-2xl bg-rose-50 p-4 text-sm font-semibold text-rose-700">{error}</p>}
      {loading && <p className="flex items-center gap-2 text-sm font-semibold text-slate-500"><Loader2 className="h-4 w-4 animate-spin" /> Loading…</p>}

      {tab === "logins" && !loading && (
        <section className="space-y-3 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative"><Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-slate-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, username, email, role" className={`${input} w-72 pl-9`} /></div>
            <label className="flex items-center gap-2 text-sm font-semibold text-slate-600"><input type="checkbox" checked={showDeleted} onChange={(e) => setShowDeleted(e.target.checked)} /> Show removed</label>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead><tr className="border-b border-slate-200 text-xs font-black uppercase tracking-wide text-slate-500">
                <th className="py-2 pr-3">Person</th><th className="pr-3">Role</th><th className="pr-3">Status</th><th className="pr-3">Member record</th><th className="pr-3">Last sign-in</th><th /></tr></thead>
              <tbody>
                {rows.map((r) => (
                  <tr key={`${r.kind}:${r.id}`} className="border-b border-slate-100 align-top">
                    <td className="py-3 pr-3"><div className="font-bold text-slate-800">{r.name || r.username}{r.isSelf && <span className="ml-2 text-xs font-semibold text-slate-400">(you)</span>}</div>
                      <div className="text-xs text-slate-500">{r.username}{r.email ? ` · ${r.email}` : ""}</div></td>
                    <td className="pr-3 font-semibold text-slate-700">{r.role}<div className="text-xs font-normal text-slate-400">{r.kind === "member" ? "Member login" : "Staff login"}</div></td>
                    <td className="pr-3"><span className={`rounded-full px-2.5 py-1 text-xs font-bold ring-1 ${STATE_STYLE[r.state]}`}>{STATE_LABEL[r.state]}</span>
                      {r.locked && <span className="ml-1.5 rounded-full bg-rose-50 px-2.5 py-1 text-xs font-bold text-rose-700 ring-1 ring-rose-200" title="Too many wrong passwords">Locked until {when(r.lockedUntil)}</span>}
                      {r.twoStep && <span className="ml-1.5 rounded-full bg-emerald-50 px-2.5 py-1 text-xs font-bold text-emerald-700 ring-1 ring-emerald-200" title="Uses two-step verification">2-step on</span>}</td>
                    <td className="pr-3 text-slate-600">{r.memberName ? `${r.memberName}${r.memberId ? ` (${r.memberId})` : ""}` : <span className="text-slate-400">{r.kind === "user" ? "Staff only" : "—"}</span>}</td>
                    <td className="pr-3 text-xs text-slate-500">{when(r.lastLogin)}</td>
                    <td className="py-2"><div className="flex flex-wrap justify-end gap-1.5">
                      {r.locked && r.actions.unlock && <button className={btnPrimary} disabled={!!busy} onClick={() => act(r, "unlock")}>Unlock</button>}
                      {r.actions.update && <button className={btnLight} onClick={() => setEditing(r)}>Edit</button>}
                      {r.actions.resetPassword && r.state !== "deleted" && <button className={btnLight} disabled={!!busy} onClick={() => setConfirm({ row: r, action: "reset-password", label: "reset the password for" })}><KeyRound className="h-3.5 w-3.5" />Reset password</button>}
                      {r.actions.restrict && (r.state === "restricted"
                        ? <button className={btnLight} disabled={!!busy} onClick={() => act(r, "unrestrict")}>Remove restriction</button>
                        : r.state === "active" && <button className={btnLight} disabled={!!busy} onClick={() => setConfirm({ row: r, action: "restrict", label: "restrict (view only)", needsReason: true })}>Restrict</button>)}
                      {r.actions.disable && (r.state === "disabled"
                        ? <button className={btnLight} disabled={!!busy} onClick={() => act(r, "enable")}><UserCheck className="h-3.5 w-3.5" />Enable</button>
                        : r.state !== "deleted" && <button className={btnLight} disabled={!!busy} onClick={() => setConfirm({ row: r, action: "disable", label: "disable", needsReason: true })}><UserMinus className="h-3.5 w-3.5" />Disable</button>)}
                      {r.twoStep && r.actions.resetTwoStep && <button className={btnLight} disabled={!!busy} onClick={() => setConfirm({ row: r, action: "reset-two-step", label: "reset two-step verification for (they will set it up again, and are signed out)" })}>Reset 2-step</button>}
                      {r.actions.signOut && r.state !== "deleted" && <button className={btnLight} disabled={!!busy} onClick={() => setConfirm({ row: r, action: "sign-out-everywhere", label: r.isSelf ? "sign yourself out on every device:" : "sign out on every device" })}>Sign out everywhere</button>}
                      {r.actions.delete && r.state !== "deleted" && <button className={btnDanger} disabled={!!busy} onClick={() => setConfirm({ row: r, action: "delete", label: "remove", needsReason: true })}>Remove</button>}
                      {r.state === "deleted" && <button className={btnLight} disabled={!!busy} onClick={() => act(r, "restore")}>Restore</button>}
                      {r.kind === "user" && r.memberId && r.actions.link && <button className={btnLight} disabled={!!busy} onClick={() => setConfirm({ row: r, action: "unlink", label: "unlink the member record from" })}>Unlink</button>}
                    </div></td>
                  </tr>
                ))}
                {rows.length === 0 && <tr><td colSpan={6} className="py-8 text-center text-slate-500">No logins to show.</td></tr>}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-slate-500">Removing a login hides it and stops it signing in; the person&apos;s member record is kept, and a removed login can be restored. A restricted login can look but not change anything.</p>
        </section>
      )}

      {tab === "todo" && report && <TodoTab report={report} busy={busy} run={run} setSecret={setSecret} />}
      {tab === "activity" && <ActivityTab />}
      {tab === "settings" && me?.canEditSettings && <SettingsTab setSecret={setSecret} />}

      {confirm && <ConfirmModal c={confirm} onCancel={() => setConfirm(null)} onOk={(reason) => { const c = confirm; setConfirm(null); void act(c.row, c.action, { reason }); }} />}
      {editing && <EditModal row={editing} roles={roles} onClose={() => setEditing(null)} onSave={(body) => { const r = editing; setEditing(null); void act(r, "update", body); }} />}
      {secret && <SecretModal s={secret} onClose={() => setSecret(null)} />}
    </div>
  );
}

function Modal({ title, onClose, children }: { title: string; onClose: () => void; children: React.ReactNode }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4" onClick={onClose}>
      <div className="w-full max-w-md space-y-4 rounded-3xl bg-white p-6 shadow-xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3"><h3 className="text-lg font-black text-slate-800">{title}</h3>
          <button onClick={onClose} aria-label="Close" className="rounded-full p-1 text-slate-400 hover:bg-slate-100"><X className="h-4 w-4" /></button></div>
        {children}
      </div>
    </div>
  );
}

function ConfirmModal({ c, onCancel, onOk }: { c: { row: Row; label: string; needsReason?: boolean }; onCancel: () => void; onOk: (reason?: string) => void }) {
  const [reason, setReason] = useState("");
  return (
    <Modal title="Are you sure?" onClose={onCancel}>
      <p className="text-sm text-slate-600">You are about to {c.label} <strong>{c.row.name || c.row.username}</strong> ({c.row.username}). This is recorded in the activity log.</p>
      {c.needsReason && <input className={`${input} w-full`} placeholder="Reason (optional)" value={reason} onChange={(e) => setReason(e.target.value)} />}
      <div className="flex justify-end gap-2"><button className={btnLight} onClick={onCancel}>Cancel</button><button className={btnPrimary} onClick={() => onOk(reason || undefined)}>Yes, continue</button></div>
    </Modal>
  );
}

function EditModal({ row, roles, onClose, onSave }: { row: Row; roles: string[]; onClose: () => void; onSave: (b: Record<string, string>) => void }) {
  const [first, ...rest] = (row.name || "").split(" ");
  const [f, setF] = useState({ firstName: first ?? "", lastName: rest.join(" "), email: row.email, role: row.role });
  const roleOptions = roles.includes(row.role) ? roles : [row.role, ...roles];
  const changed: Record<string, string> = {};
  if (row.kind === "user") {
    if (f.firstName && f.firstName !== (first ?? "")) changed.firstName = f.firstName;
    if (f.lastName && f.lastName !== rest.join(" ")) changed.lastName = f.lastName;
    if (f.email && f.email !== row.email) changed.email = f.email;
  }
  if (f.role !== row.role) changed.role = f.role;
  return (
    <Modal title={`Edit ${row.name || row.username}`} onClose={onClose}>
      {row.kind === "user" && <div className="grid grid-cols-2 gap-3">
        <input className={input} value={f.firstName} onChange={(e) => setF({ ...f, firstName: e.target.value })} placeholder="First name" />
        <input className={input} value={f.lastName} onChange={(e) => setF({ ...f, lastName: e.target.value })} placeholder="Last name" />
        <input className={`${input} col-span-2`} value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} placeholder="Email" /></div>}
      <label className="block text-xs font-black uppercase tracking-wide text-slate-500">Role
        <select className={`${input} mt-1 w-full`} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
          {roleOptions.map((r) => <option key={r} value={r} disabled={r !== row.role && !roles.includes(r)}>{r}</option>)}</select></label>
      <p className="text-xs text-slate-500">You can give roles below your own level. Role changes are recorded in the activity log.</p>
      <div className="flex justify-end gap-2"><button className={btnLight} onClick={onClose}>Cancel</button>
        <button className={btnPrimary} disabled={Object.keys(changed).length === 0} onClick={() => onSave(changed)}>Save</button></div>
    </Modal>
  );
}

function SecretModal({ s, onClose }: { s: { title: string; lines: { label: string; value: string }[] }; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const text = s.lines.map((l) => `${l.label}: ${l.value}`).join("\n");
  return (
    <Modal title={s.title} onClose={onClose}>
      <div className="space-y-2 rounded-2xl bg-slate-50 p-4 font-mono text-sm text-slate-800">{s.lines.map((l) => <div key={l.label}><span className="text-slate-500">{l.label}:</span> {l.value}</div>)}</div>
      <p className="flex items-start gap-2 text-xs font-semibold text-amber-700"><ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />This is shown once and isn&apos;t stored in readable form. Pass it to the person privately; they must choose a new password when they sign in.</p>
      <div className="flex justify-end gap-2">
        <button className={btnLight} onClick={() => { void navigator.clipboard?.writeText(text); setCopied(true); }}>{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? "Copied" : "Copy"}</button>
        <button className={btnPrimary} onClick={onClose}>Done</button></div>
    </Modal>
  );
}

function Section({ title, hint, count, children }: { title: string; hint: string; count: number; children: React.ReactNode }) {
  return (
    <section className="space-y-3 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div><h3 className="text-base font-black text-slate-800">{title} <span className="ml-1 rounded-full bg-slate-100 px-2 py-0.5 text-xs font-bold text-slate-600">{count}</span></h3><p className="text-sm text-slate-500">{hint}</p></div>
      {count === 0 ? <p className="text-sm font-semibold text-emerald-700">Nothing to do.</p> : <ul className="divide-y divide-slate-100">{children}</ul>}
    </section>
  );
}
const Li = ({ children, actions }: { children: React.ReactNode; actions?: React.ReactNode }) => (
  <li className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"><div className="min-w-0 text-slate-700">{children}</div><div className="flex flex-wrap gap-1.5">{actions}</div></li>
);

function TodoTab({ report, busy, run, setSecret }: { report: Report; busy: string; run: (k: string, fn: () => Promise<void>) => Promise<void>; setSecret: (s: { title: string; lines: { label: string; value: string }[] }) => void }) {
  const link = (userId: string, memberObjectId: string) => run(`link:${userId}`, async () => { await call("/api/admin/accounts/link", { userId, memberObjectId }); toast.success("Linked"); });
  const disable = (kind: Kind, id: string) => run(`dis:${id}`, async () => { await call("/api/admin/accounts/action", { kind, id, action: "disable", reason: "Clean-up" }); toast.success("Disabled"); });
  const invite = (m: MemberRow) => run(`inv:${m.objectId}`, async () => {
    const d = await call("/api/admin/accounts/invite", { memberObjectId: m.objectId, via: "admin" });
    setSecret({ title: `Login created for ${m.name}`, lines: [{ label: "Username", value: d.username }, { label: "Temporary password", value: d.tempPassword }] });
  });
  return (
    <div className="space-y-4">
      <Section title="Logins to link to a member" hint="Same email address as exactly one member. Check it's the same person, then link: one login then carries both their roles and their personal screens." count={report.linkable.length}>
        {report.linkable.map((l) => <Li key={l.userId} actions={<button className={btnPrimary} disabled={!!busy} onClick={() => link(l.userId, l.memberObjectId)}>Link</button>}><strong>{l.username}</strong> → {l.memberName} ({l.memberId})</Li>)}
      </Section>
      <Section title="Needs a person to decide" hint="The email matches several members (families often share one). Choose the right one." count={report.ambiguous.length}>
        {report.ambiguous.map((a) => <Li key={a.userId} actions={a.candidates.map((c) => <MemberLink key={c.memberId} c={c} onLink={(memberObjectId) => link(a.userId, memberObjectId)} />)}><strong>{a.username}</strong> could be:</Li>)}
      </Section>
      <Section title="Members who have left but can still sign in" hint="Disable the login and keep the member record." count={report.leftStillActive.length}>
        {report.leftStillActive.map((l) => <Li key={l.id} actions={<button className={btnDanger} disabled={!!busy} onClick={() => disable(l.kind, l.id)}>Disable login</button>}><strong>{l.name}</strong> ({l.username})</Li>)}
      </Section>
      <Section title="People with two logins" hint="A member login and a staff login for one person. Keep the staff login (it can hold both) and disable the member login." count={report.twoLogins.length}>
        {report.twoLogins.map((t) => <Li key={t.memberId} actions={<button className={btnLight} disabled={!!busy} onClick={() => disable("member", t.memberObjectId)}>Disable member login</button>}><strong>{t.name}</strong>: staff {t.userUsername}, member {t.username}</Li>)}
      </Section>
      <Section title="Members without a login" hint="Logins are created when someone first needs one (registration, a payment, an invite), not for everyone up front." count={report.membersWithoutLogin.length}>
        {report.membersWithoutLogin.map((m) => <Li key={m.objectId} actions={<button className={btnLight} disabled={!!busy} onClick={() => invite(m)}><UserPlus className="h-3.5 w-3.5" />Create login</button>}><strong>{m.name}</strong> {m.email && <span className="text-slate-400">· {m.email}</span>}</Li>)}
      </Section>
      <Section title="Juniors (a parent or guardian's login acts for them)" hint="Under the junior login age, so no login of their own. Make sure a guardian is recorded on the family." count={report.needGuardian.length}>
        {report.needGuardian.map((m) => <Li key={m.objectId}><strong>{m.name}</strong> <span className="text-slate-400">({m.memberId})</span></Li>)}
      </Section>
      <p className="text-xs text-slate-500">{report.staffOnly.length} staff login(s) have no member record. That&apos;s allowed (for example association staff or a developer).</p>
    </div>
  );
}
const MemberLink = ({ c, onLink }: { c: { memberId: string; objectId: string; name: string }; onLink: (objectId: string) => void }) => (
  <button className={btnLight} onClick={() => onLink(c.objectId)} title="Link to this member">{c.name} ({c.memberId})</button>
);

function ActivityTab() {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [type, setType] = useState("");
  const [q, setQ] = useState("");
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [err, setErr] = useState("");
  const params = useMemo(() => { const p = new URLSearchParams(); if (type) p.set("type", type); if (q.trim()) p.set("q", q.trim()); if (from) p.set("from", from); if (to) p.set("to", to); return p; }, [type, q, from, to]);
  useEffect(() => {
    const t = setTimeout(() => { call(`/api/admin/accounts/events?${params}`, undefined, "GET").then((d) => { setEvents(d.events); setErr(""); }).catch((e) => setErr(e.message)); }, 200);
    return () => clearTimeout(t);
  }, [params]);
  return (
    <section className="space-y-3 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
      <div className="flex flex-wrap items-center gap-2">
        <input className={`${input} w-56`} placeholder="Person" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className={input} value={type} onChange={(e) => setType(e.target.value)}><option value="">All activity</option>
          <option value="login,login_failed,login_blocked,logout,idle_logout">Sign-ins and sign-outs</option>
          <option value="persona_switch,role_change">Role changes</option>
          <option value="account_update,account_restrict,account_unrestrict,account_disable,account_enable,account_delete,account_restore,password_reset,account_link,account_unlink,account_invite,account_create">Account actions</option></select>
        <input type="date" className={input} value={from} onChange={(e) => setFrom(e.target.value)} /><span className="text-slate-400">to</span>
        <input type="date" className={input} value={to} onChange={(e) => setTo(e.target.value)} />
        <a className={btnLight} href={`/api/admin/accounts/events?${new URLSearchParams([...params, ["format", "csv"], ["limit", "1000"]])}`}>Download CSV</a>
      </div>
      {err && <p className="text-sm font-semibold text-rose-600">{err}</p>}
      <div className="overflow-x-auto"><table className="w-full text-left text-sm">
        <thead><tr className="border-b border-slate-200 text-xs font-black uppercase tracking-wide text-slate-500"><th className="py-2 pr-3">When</th><th className="pr-3">What</th><th className="pr-3">Who</th><th className="pr-3">Role</th><th>Detail</th></tr></thead>
        <tbody>{events.map((e) => (
          <tr key={e.eventId} className="border-b border-slate-100 align-top">
            <td className="py-2 pr-3 text-xs text-slate-500">{when(e.at)}</td>
            <td className="pr-3 font-semibold text-slate-800">{EVENT_LABEL[e.type] ?? e.type}</td>
            <td className="pr-3">{e.actor?.name || e.actor?.username || "—"}{e.target?.username && <div className="text-xs text-slate-500">on {e.target.name || e.target.username}</div>}</td>
            <td className="pr-3 text-xs text-slate-600">{e.actor?.role ?? ""}{e.actor?.roles && e.actor.roles.length > 1 && <div className="text-slate-400">{e.actor.roles.join(", ")}</div>}</td>
            <td className="max-w-xs break-words text-xs text-slate-500">{e.detail ? Object.entries(e.detail).map(([k, v]) => `${k}: ${typeof v === "object" ? JSON.stringify(v) : String(v)}`).join(" · ") : ""}</td>
          </tr>))}
          {events.length === 0 && <tr><td colSpan={5} className="py-8 text-center text-slate-500">No activity found.</td></tr>}</tbody></table></div>
    </section>
  );
}

function SettingsTab({ setSecret }: { setSecret: (s: { title: string; lines: { label: string; value: string }[] }) => void }) {
  const [s, setS] = useState<Settings | null>(null);
  const [saving, setSaving] = useState(false);
  const [plan, setPlan] = useState<{ created: { kind: string; orgName: string; username: string }[]; alreadyHad: number } | null>(null);
  useEffect(() => { call("/api/admin/accounts/settings", undefined, "GET").then((d) => setS(d.settings)).catch((e) => toast.error(e.message)); }, []);
  if (!s) return null;
  const save = async () => { setSaving(true); try { const d = await call("/api/admin/accounts/settings", s, "PUT"); setS(d.settings); toast.success("Saved"); } catch (e) { toast.error((e as Error).message); } finally { setSaving(false); } };
  const preview = async () => { try { setPlan(await call("/api/admin/accounts/org-admins", { dryRun: true })); } catch (e) { toast.error((e as Error).message); } };
  const create = async () => {
    try {
      const d = await call("/api/admin/accounts/org-admins", {});
      setPlan(null);
      const csv = ["type,organisation,username,role,temporary_password", ...d.created.map((c: { kind: string; orgName: string; username: string; role: string; tempPassword: string }) => [c.kind, `"${String(c.orgName).replace(/"/g, '""')}"`, c.username, c.role, c.tempPassword].join(","))].join("\n");
      const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
      const a = document.createElement("a"); a.href = url; a.download = "org-admin-logins.csv"; a.click(); URL.revokeObjectURL(url);
      setSecret({ title: `${d.created.length} administrator login(s) created`, lines: [{ label: "Passwords", value: "downloaded as org-admin-logins.csv. Hand each one to the right person, then delete the file." }] });
    } catch (e) { toast.error((e as Error).message); }
  };
  return (
    <div className="space-y-4">
      <section className="space-y-4 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <h3 className="text-base font-black text-slate-800">Sign-in settings</h3>
        <label className="block text-sm font-semibold text-slate-700">Sign people out after being idle for
          <span className="ml-2 inline-flex items-center gap-2"><input type="number" min={1} max={240} className={`${input} w-24`} value={s.idleMinutes} onChange={(e) => setS({ ...s, idleMinutes: Number(e.target.value) })} /> minutes (1 to 240)</span>
          <span className="mt-1 block text-xs font-normal text-slate-500">They are signed out completely and returned to the club or association home page they were using.</span></label>
        <label className="block text-sm font-semibold text-slate-700">Juniors under
          <span className="ml-2 inline-flex items-center gap-2"><input type="number" min={10} max={18} className={`${input} w-24`} value={s.juniorLoginAge} onChange={(e) => setS({ ...s, juniorLoginAge: Number(e.target.value) })} /> years</span>
          <span className="mt-1 block text-xs font-normal text-slate-500">don&apos;t get a login of their own; a parent or guardian&apos;s login acts for them.</span></label>
        <label className="block text-sm font-semibold text-slate-700">A sign-in lasts
          <span className="ml-2 inline-flex items-center gap-2"><input type="number" min={1} max={72} className={`${input} w-24`} value={s.sessionHours ?? 12} onChange={(e) => setS({ ...s, sessionHours: Number(e.target.value) })} /> hours</span>
          <span className="mt-1 block text-xs font-normal text-slate-500">The sign-in ends when the browser closes, or after this long, whichever comes first.</span></label>
        <label className="flex items-start gap-2 text-sm font-semibold text-slate-700">
          <input type="checkbox" className="mt-1" checked={s.allowRemember !== false} onChange={(e) => setS({ ...s, allowRemember: e.target.checked })} />
          <span>Allow &quot;keep me signed in on this device&quot;
            <span className="mt-1 block text-xs font-normal text-slate-500">Never offered to administrator and staff roles. When used, the person stays signed in for
              <input type="number" min={1} max={30} className={`${input} mx-2 w-20`} value={s.rememberDays ?? 14} onChange={(e) => setS({ ...s, rememberDays: Number(e.target.value) })} />days and isn&apos;t signed out for being idle.</span></span></label>
        <label className="flex items-start gap-2 text-sm font-semibold text-slate-700">
          <input type="checkbox" className="mt-1" checked={s.twoStepForAdmins !== false} onChange={(e) => setS({ ...s, twoStepForAdmins: e.target.checked })} />
          <span>Require two-step verification for administrators
            <span className="mt-1 block text-xs font-normal text-slate-500">Super, association and club administrators must set up an authenticator app or emailed codes before they can use the admin area. If someone loses their phone, use &quot;Reset 2-step&quot; on their login.</span></span></label>
        <button className={btnPrimary} disabled={saving} onClick={save}>{saving ? "Saving…" : "Save settings"}</button>
      </section>
      <section className="space-y-3 rounded-3xl bg-white p-5 shadow-sm ring-1 ring-slate-200">
        <h3 className="text-base font-black text-slate-800">An administrator for every organisation</h3>
        <p className="text-sm text-slate-500">Creates an association-admin for each association and a club-admin for each club that doesn&apos;t have one. Existing administrators are left alone. Each new login gets a random temporary password and must choose its own at first sign-in.</p>
        <button className={btnLight} onClick={preview}>Check who would be created</button>
        {plan && (
          <div className="space-y-2 rounded-2xl bg-slate-50 p-4 text-sm">
            <p className="font-semibold text-slate-700">{plan.alreadyHad} organisation(s) already have an administrator. {plan.created.length} would be created.</p>
            <ul className="max-h-48 overflow-auto text-slate-600">{plan.created.map((c) => <li key={c.username}>{c.orgName} → {c.username}</li>)}</ul>
            {plan.created.length > 0 && <button className={btnPrimary} onClick={create}>Create {plan.created.length} login(s) and download passwords</button>}
          </div>
        )}
      </section>
    </div>
  );
}
