"use client";

// Categories: the drop-down options this club offers on its member forms (admin and public registration).
// Each list starts as the platform list; changing it makes it the club's own, and Reset goes back.

import { askConfirm } from "@/lib/ui/dialogs";
import { Suspense, useCallback, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import TypeaheadSelect from "@/components/ui/TypeaheadSelect";
import { useAuth } from "@/lib/auth/AuthContext";

interface Item { id: string; name: string; isActive: boolean; locked?: boolean; description?: string }
interface ListInfo { describe?: boolean; key: string; label: string; help: string; custom: boolean; items: Item[] }

function Categories() {
  const { user } = useAuth();
  const qs = useSearchParams();
  const [clubKey, setClubKey] = useState(qs.get("clubId") ?? "");
  const [clubs, setClubs] = useState<{ value: string; label: string }[]>([]);
  const [lists, setLists] = useState<ListInfo[]>([]);
  const current = qs.get("list") ?? "salutation"; // the menu chooses which list this page shows
  const [draft, setDraft] = useState<Item[]>([]);
  const [dirty, setDirty] = useState(false);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => { if (!clubKey && user) setClubKey(user.clubId || user.clubSlug || user.associationId || ""); }, [user, clubKey]);
  // People who are not in one club (association staff) choose which club to work on.
  useEffect(() => {
    if (!user || user.clubId || user.clubSlug) return;
    fetch("/api/admin/clubs?limit=500").then((r) => r.json()).then((j) => { const rows = (Array.isArray(j) ? j : j.clubs ?? []) as { id: string; clubId?: string; name: string }[]; setClubs([...(user.role === "super-admin" ? [{ value: "platform", label: "Platform defaults (every club starts from these)" }] : []), ...(user.associationId ? [{ value: user.associationId, label: "My association" }] : []), ...rows.map((c) => ({ value: c.id, label: c.name }))]); }).catch(() => {});
  }, [user]);

  const load = useCallback(async () => {
    if (!clubKey) return;
    setError("");
    const r = await fetch(`/api/admin/clubs/${encodeURIComponent(clubKey)}/option-lists`);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) { setError(j.error || "Couldn't load the lists."); return; }
    setLists(j.lists);
    const l = (j.lists as ListInfo[]).find((x) => x.key === current) ?? j.lists[0];
    if (l) { setDraft(l.items.map((i: Item) => ({ ...i }))); setDirty(false); setNewName(""); }
  }, [clubKey, current]);
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { void load(); }, [clubKey, current]);

  const info = lists.find((l) => l.key === current);
  const discard = () => { if (info) { setDraft(info.items.map((i) => ({ ...i }))); setDirty(false); setNewName(""); } };
  const edit = (next: Item[]) => { setDraft(next); setDirty(true); };
  const add = () => { const n = newName.trim(); if (!n) return; if (draft.some((d) => d.name.toLowerCase() === n.toLowerCase())) { toast.error(`"${n}" is already in the list`); return; } edit([...draft, { id: "", name: n, isActive: true }]); setNewName(""); };
  const move = (i: number, d: -1 | 1) => { const j = i + d; if (j < 0 || j >= draft.length) return; const c = [...draft]; [c[i], c[j]] = [c[j], c[i]]; edit(c); };

  async function save() {
    setBusy(true);
    try {
      const r = await fetch(`/api/admin/clubs/${encodeURIComponent(clubKey)}/option-lists?key=${current}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ items: draft }) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Couldn't save");
      toast.success(`${info?.label} saved`); await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't save"); } finally { setBusy(false); }
  }
  async function reset() {
    if (!(await askConfirm(`Go back to the platform ${info?.label.toLowerCase()} list? Your changes to this list will be lost.`))) return;
    setBusy(true);
    try {
      const r = await fetch(`/api/admin/clubs/${encodeURIComponent(clubKey)}/option-lists?key=${current}`, { method: "DELETE" });
      if (!r.ok) throw new Error("Couldn't reset");
      toast.success("Back to the platform list"); await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't reset"); } finally { setBusy(false); }
  }

  const inputCls = "w-full rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-bold text-slate-900 focus:border-blue-500 focus:outline-none";
  return (
    <div className="mx-auto max-w-3xl space-y-6 p-4 sm:p-6">
      <PageHeader eyebrow="Lists" title={info?.label ?? "Lists"} subtitle="A drop-down list on your member forms, including public registration. Each club and association has its own." />
      {!clubKey && <div className="max-w-sm"><label className="mb-1 block text-xs font-black uppercase text-slate-500">Club</label><TypeaheadSelect options={clubs} value="" onChange={setClubKey} placeholder="Choose a club…" ariaLabel="Club" /></div>}
      {error && <p role="alert" className="rounded-xl bg-red-50 px-3 py-2 text-sm font-bold text-red-800">{error}</p>}
      {clubKey && lists.length > 0 && (
        <div>
          {info && (
            <section className="space-y-4 rounded-2xl border-2 border-slate-100 bg-white p-5 sm:p-6" aria-label={info.label}>
              <div><h2 className="text-lg font-black text-slate-900">{info.label}</h2><p className="text-xs font-semibold text-slate-500">{info.help}. {clubKey === "platform" ? "Platform default: every club and association that has not made its own list starts from this one." : info.custom ? "This is your club's own list." : "Showing the platform list. Change anything below and save to make it your club's own."}</p></div>
              <ul className="space-y-2">
                {draft.map((d, i) => (
                  <li key={d.id || `new-${i}`} className="flex items-center gap-2">
                    <div className="flex flex-col"><button type="button" aria-label={`Move ${d.name} up`} disabled={i === 0} onClick={() => move(i, -1)} className="text-slate-400 hover:text-slate-800 disabled:opacity-30"><ArrowUp className="h-4 w-4" /></button><button type="button" aria-label={`Move ${d.name} down`} disabled={i === draft.length - 1} onClick={() => move(i, 1)} className="text-slate-400 hover:text-slate-800 disabled:opacity-30"><ArrowDown className="h-4 w-4" /></button></div>
                    <input aria-label={`Name of option ${i + 1}`} className={inputCls} maxLength={60} value={d.name} onChange={(e) => edit(draft.map((x, j) => (j === i ? { ...x, name: e.target.value } : x)))} />
                    {info.describe && <input aria-label={`Description of ${d.name || `option ${i + 1}`}`} placeholder="Description (shown beside the option)" className={inputCls} maxLength={200} value={d.description ?? ""} onChange={(e) => edit(draft.map((x, j) => (j === i ? { ...x, description: e.target.value } : x)))} />}
                    <label className="flex shrink-0 items-center gap-1.5 text-xs font-black uppercase text-slate-600"><input type="checkbox" checked={d.isActive} disabled={d.locked} title={d.locked ? "Used by the app's own rules" : undefined} onChange={(e) => edit(draft.map((x, j) => (j === i ? { ...x, isActive: e.target.checked } : x)))} />On</label>
                    <button type="button" aria-label={`Remove ${d.name}`} disabled={d.locked} title={d.locked ? "Used by the app's own rules: rename only" : undefined} onClick={() => edit(draft.filter((_, j) => j !== i))} className="rounded-lg p-2 text-red-600 hover:bg-red-50 disabled:opacity-30 disabled:hover:bg-transparent"><Trash2 className="h-4 w-4" /></button>
                  </li>))}
              </ul>
              <div className="flex gap-2"><input aria-label="New option" placeholder={`Add a ${info.label.toLowerCase()} option…`} className={inputCls} maxLength={60} value={newName} onChange={(e) => setNewName(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); add(); } }} /><button type="button" onClick={add} className="flex shrink-0 items-center gap-1 rounded-xl bg-slate-900 px-4 py-2 text-sm font-black text-white"><Plus className="h-4 w-4" />Add</button></div>
              <p className="text-xs font-semibold text-slate-500">Switch an option off to hide it from new forms without losing it on existing members. Removing one only affects the lists, never members already saved with it.</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy || !dirty} onClick={save} className="rounded-xl bg-[var(--brand-frame,#06054e)] px-5 py-2.5 text-sm font-black text-white disabled:opacity-40">{busy ? "Saving…" : "Save"}</button>
                {dirty && <button type="button" onClick={discard} className="rounded-xl border-2 border-slate-200 px-5 py-2.5 text-sm font-black text-slate-700">Discard changes</button>}
                {info.custom && <button type="button" disabled={busy} onClick={reset} className="rounded-xl border-2 border-red-200 px-5 py-2.5 text-sm font-black text-red-700">Reset to platform list</button>}
              </div>
            </section>)}
        </div>)}
    </div>
  );
}

export default function CategoriesPage() { return <Suspense fallback={null}><Categories /></Suspense>; }
