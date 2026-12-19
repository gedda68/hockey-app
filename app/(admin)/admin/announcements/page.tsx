// Write announcements for everyone, your association or your club. They arrive in members' notifications.

"use client";

import { askConfirm, askText } from "@/lib/ui/dialogs";
import { describeSharing } from "@/lib/sharing/reach";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { Loader2, Megaphone, Trash2 } from "lucide-react";

import PageHeader from "@/components/admin/PageHeader";
import { ROLE_OPTIONS } from "@/lib/announcements/audienceOptions";
import type { MessageTemplate } from "@/lib/announcements/templates";
type Audience = "global" | "association" | "club";
interface Reach { total: number; byChannel: Record<string, number>; silenced: number; capped?: boolean; people?: { memberId: string; name: string; via: "direct" | "guardian"; childName?: string }[] }
interface Deliveries { counts: Record<string, { sent: number; failed: number }>; failures: { memberId: string; name: string; channel: string; error: string }[] }
const CHANNEL_LABEL: Record<string, string> = { inApp: "In the app", email: "Email", sms: "SMS", social: "WhatsApp" };

interface Ann { targeting?: { teamIds?: string[]; maxAge?: number | null; includeGuardians?: boolean; roles?: string[]; unfinancialOnly?: boolean }; announcementId: string; level: Audience; scopeId?: string; title: string; body: string; status: string; publishAt: string; expiresAt?: string | null; createdByName?: string }

const inputCls = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800 outline-none focus:border-teal-400";
const labelCls = "mb-1 block text-xs font-black uppercase tracking-wide text-slate-400";
const AUDIENCE_LABEL: Record<Audience, string> = { global: "Everyone", association: "My association", club: "My club" };
const when = (iso: string) => new Date(iso).toLocaleString("en-AU", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit" });

async function api(url: string, init?: RequestInit) {
  const r = await fetch(url, { credentials: "include", headers: { "Content-Type": "application/json" }, ...init });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Something went wrong");
  return d;
}

export default function AnnouncementsPage() {
  const [rows, setRows] = useState<Ann[] | null>(null);
  const [audiences, setAudiences] = useState<Audience[]>([]);
  const [teams, setTeams] = useState<{ teamId: string; name: string }[]>([]);
  const [target, setTarget] = useState<{ teamIds: string[]; maxAge: string; includeGuardians: boolean; roles: string[]; unfinancialOnly: boolean }>({ teamIds: [], maxAge: "", includeGuardians: true, roles: [], unfinancialOnly: false });
  const [templates, setTemplates] = useState<MessageTemplate[]>([]);
  const [defaults, setDefaults] = useState({ clubId: "", associationId: "" });
  const [form, setForm] = useState({ level: "club" as Audience, title: "", body: "", link: "", publishAt: "", expiresAt: "" });
  const [sharing, setSharing] = useState({ childAssociations: false, clubs: false });
  const [busy, setBusy] = useState(false);
  const [pages, setPages] = useState<{ ownerLevel: string; ownerId: string }[]>([]);
  const [toSocial, setToSocial] = useState(false);
  const [reach, setReach] = useState<Reach | null>(null);
  const [log, setLog] = useState<Record<string, Deliveries | "loading">>({});

  const load = useCallback(async () => {
    try {
      const d = await api("/api/admin/announcements");
      setRows(d.announcements ?? []);
      setAudiences(d.audiences ?? []);
      setTeams(d.teams ?? []);
      setDefaults(d.defaults ?? { clubId: "", associationId: "" });
      if (d.audiences?.length && !d.audiences.includes("club")) setForm((f) => ({ ...f, level: d.audiences[0] }));
    } catch (e) { setRows([]); toast.error(e instanceof Error ? e.message : "Couldn't load"); }
  }, []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { api("/api/admin/social/accounts").then((d) => setPages(d.accounts ?? [])).catch(() => setPages([])); }, []);

  // How many people it would reach, updated as the author changes the audience or narrows it.
  useEffect(() => {
    if (audiences.length === 0) return () => undefined;
    let live = true;
    const scopeId = form.level === "club" ? defaults.clubId : form.level === "association" ? defaults.associationId : "";
    const t = setTimeout(async () => {
      try {
        const d = await api("/api/admin/announcements/preview", { method: "POST", body: JSON.stringify({ level: form.level, scopeId, targeting: form.level === "global" ? undefined : { teamIds: form.level === "club" ? target.teamIds : [], maxAge: target.maxAge ? Number(target.maxAge) : null, includeGuardians: target.includeGuardians, roles: target.roles, unfinancialOnly: target.unfinancialOnly } }) });
        if (live) setReach(d);
      } catch { if (live) setReach(null); }
    }, 400);
    return () => { live = false; clearTimeout(t); };
  }, [form.level, target, defaults, audiences]);

  const resendFailed = async (a: Ann) => {
    try {
      const d = await api(`/api/admin/announcements/${a.announcementId}/deliveries/resend`, { method: "POST" });
      toast.success(`Tried ${d.attempted}: ${d.sent} sent, ${d.failed} still failing${d.skipped ? `, ${d.skipped} skipped` : ""}`);
      const fresh = await api(`/api/admin/announcements/${a.announcementId}/deliveries`);
      setLog((l) => ({ ...l, [a.announcementId]: fresh }));
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
  };

  const showLog = async (a: Ann) => {
    if (log[a.announcementId] && log[a.announcementId] !== "loading") { setLog((l) => { const n = { ...l }; delete n[a.announcementId]; return n; }); return; }
    setLog((l) => ({ ...l, [a.announcementId]: "loading" }));
    try { const d = await api(`/api/admin/announcements/${a.announcementId}/deliveries`); setLog((l) => ({ ...l, [a.announcementId]: d })); }
    catch (e) { setLog((l) => { const n = { ...l }; delete n[a.announcementId]; return n; }); toast.error(e instanceof Error ? e.message : "Couldn't load"); }
  };

  const targeted = target.teamIds.length > 0 || !!target.maxAge || target.roles.length > 0 || target.unfinancialOnly;
  const scopeForPost = form.level === "club" ? defaults.clubId : form.level === "association" ? defaults.associationId : "";
  const canPost = form.level !== "global" && !targeted && pages.some((p) => p.ownerLevel === form.level && p.ownerId === scopeForPost);

  const tplQuery = `level=${form.level === "association" ? "association" : "club"}&scopeId=${encodeURIComponent(form.level === "association" ? defaults.associationId : defaults.clubId)}`;
  const loadTemplates = useCallback(async () => {
    if (form.level === "global") { setTemplates([]); return; }
    const id = form.level === "association" ? defaults.associationId : defaults.clubId;
    if (!id) return;
    try { setTemplates((await api(`/api/admin/message-templates?level=${form.level}&scopeId=${encodeURIComponent(id)}`)).templates ?? []); } catch { setTemplates([]); }
  }, [form.level, defaults]);
  useEffect(() => { void (async () => { await loadTemplates(); })(); }, [loadTemplates]);
  const saveTemplate = async () => {
    const name = (await askText("Name this template"));
    if (!name) return;
    try {
      await api(`/api/admin/message-templates?${tplQuery}`, { method: "POST", body: JSON.stringify({ name, title: form.title, body: form.body, roles: target.roles, unfinancialOnly: target.unfinancialOnly }) });
      toast.success("Template saved");
      await loadTemplates();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't save"); }
  };

  const publish = async () => {
    setBusy(true);
    try {
      const scopeId = form.level === "club" ? defaults.clubId : form.level === "association" ? defaults.associationId : "";
      await api("/api/admin/announcements", { method: "POST", body: JSON.stringify({ ...form, sharing: form.level === "association" ? sharing : undefined, scopeId, postToSocial: canPost && toSocial, targeting: form.level === "global" ? undefined : { teamIds: form.level === "club" ? target.teamIds : [], maxAge: target.maxAge ? Number(target.maxAge) : null, includeGuardians: target.includeGuardians, roles: target.roles, unfinancialOnly: target.unfinancialOnly }, link: form.link || null, publishAt: form.publishAt || null, expiresAt: form.expiresAt || null }) });
      toast.success("Announcement published");
      setForm({ ...form, title: "", body: "", link: "", publishAt: "", expiresAt: "" });
      setTarget({ teamIds: [], maxAge: "", includeGuardians: true, roles: [], unfinancialOnly: false });
      setToSocial(false);
      await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); } finally { setBusy(false); }
  };

  const setStatus = async (a: Ann, status: "withdrawn" | "published") => {
    try { await api(`/api/admin/announcements/${a.announcementId}`, { method: "PATCH", body: JSON.stringify({ status }) }); await load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
  };
  const remove = async (a: Ann) => {
    if (!(await askConfirm("Delete this announcement? This can't be undone."))) return;
    try { await api(`/api/admin/announcements/${a.announcementId}`, { method: "DELETE" }); toast.success("Deleted"); await load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Failed"); }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <PageHeader eyebrow="Communication" title="Announcements" subtitle="Write a message for your members. It appears in their notifications (unless they've switched announcements off)." />

      <div className="space-y-4 rounded-2xl border-2 border-slate-100 bg-white p-5 shadow-sm">
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className={labelCls}>Who it's for</label>
            <select className={inputCls} value={form.level} onChange={(e) => setForm({ ...form, level: e.target.value as Audience })}>
              {audiences.map((a) => <option key={a} value={a}>{AUDIENCE_LABEL[a]}</option>)}
            </select></div>
          <div><label className={labelCls}>Link (optional)</label><input className={inputCls} placeholder="/events or https://…" value={form.link} onChange={(e) => setForm({ ...form, link: e.target.value })} /></div>
          {form.level === "association" && (
            <div className="space-y-2 rounded-xl bg-slate-50 p-3 sm:col-span-2">
              <div className="text-xs font-black uppercase tracking-wide text-slate-400">Share down (optional)</div>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={sharing.childAssociations} onChange={(e) => setSharing({ ...sharing, childAssociations: e.target.checked })} /> Also to all associations reporting to this one</label>
              <label className="flex items-center gap-2 text-sm font-semibold text-slate-700"><input type="checkbox" checked={sharing.clubs} onChange={(e) => setSharing({ ...sharing, clubs: e.target.checked })} /> Also to all clubs reporting to this one</label>
              <p className="text-xs text-slate-600">{describeSharing(sharing)}. Tick both for a global announcement.</p>
            </div>
          )}
          {form.level !== "global" && (
            <div className="space-y-3 rounded-xl bg-slate-50 p-3 sm:col-span-2">
              <div className="text-xs font-black uppercase tracking-wide text-slate-400">Narrow it down (optional)</div>
              {form.level === "club" && teams.length > 0 && (
                <div className="flex flex-wrap gap-2">
                  {teams.map((t) => {
                    const on = target.teamIds.includes(t.teamId);
                    return <button type="button" key={t.teamId} onClick={() => setTarget({ ...target, teamIds: on ? target.teamIds.filter((x) => x !== t.teamId) : [...target.teamIds, t.teamId] })} className={`rounded-lg px-3 py-1 text-xs font-black ${on ? "bg-teal-500 text-white" : "bg-white text-slate-500"}`}>{t.name}</button>;
                  })}
                </div>
              )}
              <div className="flex flex-wrap gap-2" role="group" aria-label="Roles">
                {ROLE_OPTIONS.map((r) => {
                  const on = target.roles.includes(r.key);
                  return <button type="button" key={r.key} aria-pressed={on} onClick={() => setTarget({ ...target, roles: on ? target.roles.filter((x) => x !== r.key) : [...target.roles, r.key] })} className={`rounded-lg px-3 py-1 text-xs font-black ${on ? "bg-indigo-500 text-white" : "bg-white text-slate-500"}`}>{r.label}</button>;
                })}
              </div>
              <div className="flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 text-xs font-bold text-slate-600"><input type="checkbox" checked={target.unfinancialOnly} onChange={(e) => setTarget({ ...target, unfinancialOnly: e.target.checked })} /> Only people who haven&apos;t paid or registered this season</label>
                <label className="flex items-center gap-2 text-xs font-bold text-slate-600">Aged up to <input type="number" min={4} max={99} className="w-20 rounded-lg border-2 border-slate-200 px-2 py-1" value={target.maxAge} onChange={(e) => setTarget({ ...target, maxAge: e.target.value })} /></label>
                <label className="flex items-center gap-2 text-xs font-bold text-slate-600"><input type="checkbox" checked={target.includeGuardians} onChange={(e) => setTarget({ ...target, includeGuardians: e.target.checked })} /> Also send to parents and guardians</label>
              </div>
              <p className="text-xs font-semibold text-slate-400">{targeted ? "Only people who match get it." : "Leave blank to reach everyone in the audience."}</p>
            </div>
          )}
          {form.level !== "global" && (
            <div className="flex flex-wrap items-center gap-2 sm:col-span-2">
              <label className="flex items-center gap-2 text-xs font-bold text-slate-600">Start from a template
                <select className="rounded-lg border-2 border-slate-200 px-2 py-1 text-xs font-semibold" value="" onChange={(e) => { const t = templates.find((x) => x.templateId === e.target.value); if (t) { setForm((f) => ({ ...f, title: t.title, body: t.body })); setTarget((x) => ({ ...x, roles: t.roles, unfinancialOnly: t.unfinancialOnly })); } }}>
                  <option value="">Choose…</option>
                  {templates.map((t) => <option key={t.templateId} value={t.templateId}>{t.name}{t.starter ? " (starter)" : ""}</option>)}
                </select>
              </label>
              <button type="button" disabled={!form.title.trim() || !form.body.trim()} onClick={saveTemplate} className="rounded-lg border-2 border-slate-200 px-3 py-1 text-xs font-black text-slate-600 disabled:opacity-40">Save as template</button>
            </div>
          )}
          <div className="sm:col-span-2"><label className={labelCls}>Headline</label><input className={inputCls} maxLength={120} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className={labelCls}>Message</label><textarea className={inputCls} rows={4} maxLength={2000} value={form.body} onChange={(e) => setForm({ ...form, body: e.target.value })} /></div>
          <div><label className={labelCls}>Publish at (blank = now)</label><input type="datetime-local" className={inputCls} value={form.publishAt} onChange={(e) => setForm({ ...form, publishAt: e.target.value })} /></div>
          <div><label className={labelCls}>Remove after (blank = 14 days)</label><input type="datetime-local" className={inputCls} value={form.expiresAt} onChange={(e) => setForm({ ...form, expiresAt: e.target.value })} /></div>
        </div>
        {canPost ? (
          <label className="flex items-center gap-2 text-sm font-bold text-slate-600"><input type="checkbox" checked={toSocial} onChange={(e) => setToSocial(e.target.checked)} /> Also post this publicly to our Facebook page</label>
        ) : form.level !== "global" && pages.some((p) => p.ownerLevel === form.level && p.ownerId === scopeForPost) && targeted ? (
          <p className="text-xs font-semibold text-slate-400">Announcements aimed at particular teams or ages stay private, so they can't be posted to the page.</p>
        ) : null}
        {reach && (
          <div className="rounded-xl bg-teal-50 p-3 text-sm font-semibold text-teal-900">
            <span className="font-black">{reach.capped ? "At least " : "About "}{reach.total.toLocaleString("en-AU")} {reach.total === 1 ? "person" : "people"}</span> would get this.
            {reach.total > 0 && (
              <span className="ml-1 text-teal-700">
                In the app: {reach.byChannel.inApp}
                {["email", "sms", "social"].filter((c) => reach.byChannel[c] > 0).map((c) => ` · ${CHANNEL_LABEL[c]}: ${reach.byChannel[c]}`).join("")}
                {reach.silenced > 0 ? ` · ${reach.silenced} have announcements switched off` : ""}
              </span>
            )}
            {reach.people && reach.people.length > 0 && (
              <details className="mt-2">
                <summary className="cursor-pointer text-xs font-black text-teal-800">Who would get it{reach.total > reach.people.length ? ` (first ${reach.people.length})` : ""}</summary>
                <ul className="mt-1 max-h-48 overflow-y-auto text-xs font-semibold text-teal-900">
                  {reach.people.map((p) => <li key={p.memberId}>{p.name}{p.via === "guardian" ? ` (parent of ${p.childName || "a player"})` : ""}</li>)}
                </ul>
              </details>
            )}
          </div>
        )}
        <button onClick={publish} disabled={busy || audiences.length === 0} className="inline-flex items-center gap-2 rounded-xl bg-teal-500 px-4 py-2 text-sm font-black text-white disabled:opacity-50">
          {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Megaphone className="h-4 w-4" />} Publish
        </button>
      </div>

      {rows === null ? <Loader2 className="h-6 w-6 animate-spin text-slate-400" /> : rows.length === 0 ? (
        <p className="rounded-2xl border-2 border-dashed border-slate-200 p-8 text-center text-sm font-semibold text-slate-400">No announcements yet.</p>
      ) : (
        <ul className="space-y-3">
          {rows.map((a) => (
            <li key={a.announcementId} className="rounded-2xl border-2 border-slate-100 bg-white p-4 shadow-sm">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="font-black text-slate-800">{a.title}</div>
                  <div className="text-xs font-semibold text-slate-500">{AUDIENCE_LABEL[a.level]} · {Date.parse(a.publishAt) > Date.now() ? `goes out ${when(a.publishAt)}` : `sent ${when(a.publishAt)}`}{a.createdByName ? ` · ${a.createdByName}` : ""}{a.targeting?.teamIds?.length ? ` · ${a.targeting.teamIds.length} team${a.targeting.teamIds.length === 1 ? "" : "s"}` : ""}{a.targeting?.maxAge ? ` · up to age ${a.targeting.maxAge}` : ""}</div>
                  <p className="mt-1 text-sm text-slate-600">{a.body}</p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`rounded-full px-2 py-1 text-xs font-black capitalize ${a.status === "published" ? "bg-emerald-100 text-emerald-700" : "bg-slate-100 text-slate-500"}`}>{a.status}</span>
                  <button onClick={() => remove(a)} aria-label="Delete announcement" className="text-slate-300 hover:text-red-500"><Trash2 className="h-4 w-4" /></button>
                </div>
              </div>
              <div className="mt-3 flex gap-2">
                <button onClick={() => setStatus(a, a.status === "published" ? "withdrawn" : "published")} className="rounded-lg bg-slate-100 px-3 py-1 text-xs font-black text-slate-600">
                  {a.status === "published" ? "Withdraw" : "Publish again"}
                </button>
                <button onClick={() => showLog(a)} className="rounded-lg bg-slate-100 px-3 py-1 text-xs font-black text-slate-600">{log[a.announcementId] ? "Hide delivery" : "Delivery"}</button>
              </div>
              {log[a.announcementId] === "loading" && <Loader2 className="mt-3 h-4 w-4 animate-spin text-slate-400" />}
              {log[a.announcementId] && log[a.announcementId] !== "loading" && (() => {
                const d = log[a.announcementId] as Deliveries;
                return (
                  <div className="mt-3 space-y-2 border-t border-slate-100 pt-3 text-sm">
                    <div className="flex flex-wrap gap-x-5 gap-y-1">
                      {Object.keys(CHANNEL_LABEL).map((c) => <span key={c} className="font-semibold text-slate-600">{CHANNEL_LABEL[c]}: <b>{d.counts[c]?.sent ?? 0}</b>{(d.counts[c]?.failed ?? 0) > 0 && <b className="text-red-600"> ({d.counts[c].failed} failed)</b>}</span>)}
                    </div>
                    {d.failures.length > 0 && <button onClick={() => resendFailed(a)} className="rounded-lg bg-teal-500 px-3 py-1 text-xs font-black text-white">Resend to failures</button>}
                    {d.failures.length > 0 && (
                      <ul className="divide-y divide-slate-100 text-xs">
                        {d.failures.map((f, i) => <li key={`${f.memberId}${f.channel}${i}`} className="flex justify-between gap-3 py-1"><span className="font-bold text-slate-700">{f.name} · {CHANNEL_LABEL[f.channel]}</span><span className="text-red-600">{f.error}</span></li>)}
                      </ul>
                    )}
                    <p className="text-xs font-semibold text-slate-400">People are counted when their notification is created. Anyone who hasn't opened the app and has no email, SMS or WhatsApp switched on is picked up the next time they do.</p>
                  </div>
                );
              })()}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
