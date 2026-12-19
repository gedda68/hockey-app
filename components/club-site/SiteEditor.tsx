// components/club-site/SiteEditor.tsx
// Club and association admins run their public website here: header picture, menu names, pages (built-in and new ones that add a
// menu item) with full rich text, images and documents, and the sponsors shown in the left sidebar.

"use client";

import { askConfirm } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import { ExternalLink, ImagePlus, Plus, Trash2 } from "lucide-react";
import SiteHtmlEditor from "@/components/club-site/SiteHtmlEditor";
import ClubPartnersEditor, { type ClubPartnerRow } from "@/components/admin/clubs/ClubPartnersEditor";
import {
  MAX_LABEL, siteKind, type SiteOwnerType,
  type ClubSiteConfig, type MenuLink, MAX_LINKS,
} from "@/lib/public/clubSiteMenu";

import BackLink from "@/components/ui/BackLink";
interface Sec { id: string; label: string; heading?: string; html: string }
interface PageRow { pageId: string; kind: "builtin" | "custom"; key?: string; slug?: string; title: string; menuLabel: string; heading?: string; mainLabel?: string; html: string; sections?: Sec[]; published: boolean; order: number; placement?: "menu" | "more"; group?: string }
interface Loaded { club: { id: string; slug: string; name: string }; config: ClubSiteConfig; sponsors: ClubPartnerRow[]; pages: PageRow[] }

const MAIN_DEFAULTS: Record<string, string> = { competitions: "Competitions", tournaments: "Tournaments", clubs: "Clubs", home: "Home", news: "News", mens: "Teams", womens: "Teams", fixtures: "Fixtures", events: "Events", info: "About", shop: "Shop", join: "Join", contact: "Contact" };
const BUILTIN_TITLES: Record<string, string> = { home: "Home page welcome", news: "News page", mens: "Men’s teams page", womens: "Women’s teams page", fixtures: "Fixtures page", events: "Events page", info: "Info page", shop: "Shop page", join: "Join page", contact: "Contact page" };
type Rec = Record<string, { label?: string; hidden?: boolean } | undefined>;
const card = "rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100";
const input = "w-full rounded-xl border border-slate-300 px-3 py-2 text-sm";
const primary = "rounded-xl bg-[var(--brand-frame,#06054e)] px-5 py-2.5 text-sm font-black uppercase tracking-wide text-white hover:bg-[#1a1870] disabled:opacity-50";

type Editing = { pageId: string | null; kind: "builtin" | "custom"; key?: string; title: string; menuLabel: string; heading: string; mainLabel: string; html: string; sections: Sec[]; published: boolean; order: number; placement?: "menu" | "more"; group?: string };

export default function SiteEditor({ ownerType, id, backHref, siteUrl }: { ownerType: SiteOwnerType; id: string; backHref: string; siteUrl: string }) {
  const kind = siteKind(ownerType);
  const noun = ownerType === "association" ? "association" : "club";
  const uploadBase = `${noun === "club" ? "clubs" : "associations"}/${id}`;
  const [data, setData] = useState<Loaded | null>(null);
  const [tab, setTab] = useState<"header" | "pages" | "sponsors">("header");
  const [config, setConfig] = useState<ClubSiteConfig>({ menu: {} });
  const [sponsors, setSponsors] = useState<ClubPartnerRow[]>([]);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [saving, setSaving] = useState(false);
  const [sec, setSec] = useState(-1); // -1 = the page's own content, otherwise the index of the button-section being edited
  const [uploading, setUploading] = useState(false);

  const load = useCallback(async () => {
    const res = await fetch(`/api/admin/club-site?clubId=${encodeURIComponent(id)}&ownerType=${ownerType}`);
    if (!res.ok) { toast.error("You can’t manage this website."); return; }
    const d = (await res.json()) as Loaded;
    setData(d); setConfig(d.config); setSponsors(d.sponsors.map((s) => ({ name: s.name, url: s.url ?? "", logoUrl: s.logoUrl ?? "", category: s.category ?? "" })));
  }, [id]);
  useEffect(() => { void load(); }, [load]);

  const save = async (body: Record<string, unknown>, msg: string) => {
    if (!data) return false;
    setSaving(true);
    try {
      const res = await fetch("/api/admin/club-site", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clubId: data.club.id, ownerType, ...body }) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Save failed");
      toast.success(msg); await load(); return true;
    } catch (e) { toast.error(e instanceof Error ? e.message : "Save failed"); return false; }
    finally { setSaving(false); }
  };

  const uploadHeader = async (file: File) => {
    if (!data) return;
    setUploading(true);
    try {
      const fd = new FormData(); fd.append("file", file); fd.append("category", `${uploadBase}/site`);
      const res = await fetch("/api/admin/upload/image", { method: "POST", body: fd });
      const j = await res.json().catch(() => ({}));
      if (!res.ok || !j.url) throw new Error(j.error || "Upload failed");
      setConfig((c) => ({ ...c, headerImageUrl: j.url }));
    } catch (e) { toast.error(e instanceof Error ? e.message : "Upload failed"); }
    finally { setUploading(false); }
  };

  const savePage = async () => {
    if (!data || !editing) return;
    if (editing.kind === "custom" && !editing.title.trim()) { toast.error("Give the page a title"); return; }
    setSaving(true);
    try {
      const url = editing.pageId ? `/api/admin/club-site/pages/${encodeURIComponent(editing.pageId)}` : "/api/admin/club-site/pages";
      const body = { clubId: data.club.id, ownerType, heading: editing.heading, mainLabel: editing.mainLabel, html: editing.html, sections: editing.sections.filter((s) => s.label.trim()), published: editing.published, ...(editing.kind === "custom" ? { title: editing.title, menuLabel: editing.menuLabel, order: editing.order, placement: editing.placement ?? "menu", group: editing.group ?? "" } : {}) };
      const res = await fetch(url, { method: editing.pageId ? "PUT" : "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error((await res.json().catch(() => ({}))).error || "Save failed");
      toast.success("Page saved"); setEditing(null); await load();
    } catch (e) { toast.error(e instanceof Error ? e.message : "Save failed"); }
    finally { setSaving(false); }
  };

  const editCustom = (p: PageRow) => { setSec(-1); setEditing({ pageId: p.pageId, kind: "custom", title: p.title, menuLabel: p.menuLabel, heading: p.heading ?? "", mainLabel: p.mainLabel ?? "", html: p.html, sections: p.sections ?? [], published: p.published, order: p.order, placement: p.placement, group: p.group }); setTab("pages"); };
  const addStandard = async () => {
    if (!data) return;
    const res = await fetch("/api/admin/club-site/pages/standard", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ clubId: data.club.id, ownerType }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) { toast.error(j.error || "Couldn’t add the pages"); return; }
    toast.success(j.created?.length ? `Added ${j.created.length} draft page${j.created.length === 1 ? "" : "s"}. Open each to write it and publish.` : "Those pages already exist");
    await load();
  };
  const links = config.links ?? [];
  const setLinks = (next: MenuLink[]) => setConfig((c) => ({ ...c, links: next }));
  const removePage = async (p: PageRow) => {
    if (!data || !(await askConfirm(p.kind === "custom" ? `Delete “${p.title}”? Its menu item goes too.` : "Remove your text and go back to the standard content?"))) return;
    const res = await fetch(`/api/admin/club-site/pages/${encodeURIComponent(p.pageId)}?clubId=${encodeURIComponent(data.club.id)}&ownerType=${ownerType}`, { method: "DELETE" });
    if (res.ok) { toast.success("Removed"); setEditing(null); await load(); } else toast.error("Couldn’t remove it");
  };

  if (!data) return <div className="p-8 text-sm text-slate-500">Loading…</div>;
  const custom = data.pages.filter((p) => p.kind === "custom");
  const builtin = (k: string) => data.pages.find((p) => p.kind === "builtin" && p.key === k);

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <BackLink href={backHref}>{data.club.name}</BackLink>
          <h1 className="text-3xl font-black text-[var(--brand-ink,#06054e)]">{noun === "club" ? "Club" : "Association"} website</h1>
          <p className="text-sm text-slate-500">Everything visitors see on your public site.</p>
        </div>
        <a href={ownerType === "club" ? `/clubs/${data.club.slug}` : siteUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-sm font-bold text-[var(--brand-ink,#06054e)] hover:underline">View site <ExternalLink size={14} /></a>
      </header>

      <div role="tablist" className="flex gap-2">
        {([["header", "Header & menu"], ["pages", "Pages"], ["sponsors", "Sponsors"]] as const).map(([k, l]) => (
          <button key={k} role="tab" aria-selected={tab === k} onClick={() => { setTab(k); setEditing(null); }} className={`rounded-full px-4 py-2 text-sm font-bold ${tab === k ? "bg-[var(--brand-frame,#06054e)] text-white" : "bg-white text-slate-700 ring-1 ring-slate-200"}`}>{l}</button>
        ))}
      </div>

      {tab === "header" && (
        <>
          <section className={card}>
            <h2 className="mb-1 text-sm font-black uppercase tracking-widest text-[var(--brand-ink,#06054e)]">Header picture</h2>
            <p className="mb-3 text-xs text-slate-500">Shown behind the club name and menu, under your club colours so the text stays readable. Wide images work best.</p>
            {config.headerImageUrl && (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={config.headerImageUrl} alt="Header preview" className="mb-3 h-32 w-full rounded-2xl object-cover" />
            )}
            <div className="flex flex-wrap gap-2">
              <label className={`${primary} inline-flex cursor-pointer items-center gap-2`}><ImagePlus size={16} />{uploading ? "Uploading…" : config.headerImageUrl ? "Change picture" : "Add picture"}
                <input type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) void uploadHeader(f); }} />
              </label>
              {config.headerImageUrl && <button className="rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-bold" onClick={() => setConfig((c) => ({ ...c, headerImageUrl: undefined }))}>Remove</button>}
            </div>
          </section>
          <section className={card}>
            <h2 className="mb-1 text-sm font-black uppercase tracking-widest text-[var(--brand-ink,#06054e)]">Menu names</h2>
            <p className="mb-3 text-xs text-slate-500">Rename any menu item or hide the ones you don’t use. Home and Login always stay. Pages and links you add appear after {ownerType === "association" ? "Tournaments" : "Shop"}.</p>
            <ul className="space-y-2">
              {kind.keys.map((k) => (
                <li key={k} className="grid items-center gap-2 sm:grid-cols-[8rem_1fr_6rem]">
                  <span className="text-sm font-bold text-slate-600">{kind.labels[k]}</span>
                  <input className={input} maxLength={MAX_LABEL} placeholder={kind.labels[k]} value={(config.menu as Rec)[k]?.label ?? ""} aria-label={`Menu name for ${kind.labels[k]}`}
                    onChange={(e) => setConfig((c) => ({ ...c, menu: { ...c.menu, [k]: { ...(c.menu as Rec)[k], label: e.target.value } } }))} />
                  {kind.always.includes(k) ? <span className="text-xs text-slate-400">Always shown</span> : (
                    <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean((config.menu as Rec)[k]?.hidden)} onChange={(e) => setConfig((c) => ({ ...c, menu: { ...c.menu, [k]: { ...(c.menu as Rec)[k], hidden: e.target.checked } } }))} />Hide</label>
                  )}
                </li>
              ))}
            </ul>
          </section>
          <section className={card}>
            <h2 className="mb-1 text-sm font-black uppercase tracking-widest text-[var(--brand-ink,#06054e)]">Your own menu items</h2>
            <p className="mb-3 text-xs text-slate-500">Add a menu item that opens one of your pages or any web address, email or phone number. They appear after {ownerType === "association" ? "Tournaments" : "Shop"}, pages first, then links in this order.</p>
            {custom.length > 0 && (
              <ul className="mb-3 space-y-2">
                {custom.map((p) => (
                  <li key={p.pageId} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-slate-50 px-4 py-2.5 ring-1 ring-slate-100">
                    <span className="text-sm"><b className="text-slate-800">{p.menuLabel}</b> <span className="text-xs text-slate-500">page · {p.published ? "Published" : "Draft"}</span></span>
                    <span className="flex gap-2">
                      <button type="button" className="rounded-lg bg-white px-3 py-1.5 text-xs font-black uppercase ring-1 ring-slate-300" onClick={() => editCustom(p)}>Edit</button>
                      <button type="button" className="rounded-lg px-3 py-1.5 text-xs font-bold text-rose-600 hover:bg-rose-50" onClick={() => void removePage(p)}>Remove</button>
                    </span>
                  </li>
                ))}
              </ul>
            )}
            <ul className="space-y-2">
              {links.map((l, i) => (
                <li key={l.id || i} className="grid items-center gap-2 rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-100 sm:grid-cols-[10rem_1fr_auto]">
                  <input className={input} maxLength={MAX_LABEL} placeholder="Menu name" aria-label="Menu name" value={l.label} onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                  <input className={input} maxLength={500} placeholder="https://…, /clubs/…, mailto:…, tel:…" aria-label="Where it goes" value={l.url} onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, url: e.target.value } : x)))} />
                  <span className="flex flex-wrap items-center gap-2 text-xs font-bold">
                    <label className="flex items-center gap-1"><input type="checkbox" checked={l.newTab} onChange={(e) => setLinks(links.map((x, j) => (j === i ? { ...x, newTab: e.target.checked } : x)))} />New tab</label>
                    <button type="button" disabled={i === 0} className="rounded-lg px-2 py-1 ring-1 ring-slate-300 disabled:opacity-40" aria-label="Move up" onClick={() => { const a = [...links]; [a[i - 1], a[i]] = [a[i], a[i - 1]]; setLinks(a); }}>↑</button>
                    <button type="button" disabled={i === links.length - 1} className="rounded-lg px-2 py-1 ring-1 ring-slate-300 disabled:opacity-40" aria-label="Move down" onClick={() => { const a = [...links]; [a[i + 1], a[i]] = [a[i], a[i + 1]]; setLinks(a); }}>↓</button>
                    <button type="button" className="rounded-lg px-2 py-1 text-rose-600 hover:bg-rose-50" onClick={() => setLinks(links.filter((_, j) => j !== i))}>Remove</button>
                  </span>
                </li>
              ))}
            </ul>
            <div className="mt-3 flex flex-wrap gap-2">
              {links.length < MAX_LINKS && <button type="button" className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-400 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-white" onClick={() => setLinks([...links, { id: "", label: "", url: "", newTab: false }])}><Plus size={12} /> Add menu item (link)</button>}
              <button type="button" className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-400 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-white" onClick={() => { setSec(-1); setEditing({ pageId: null, kind: "custom", title: "", menuLabel: "", heading: "", mainLabel: "", html: "", sections: [], published: true, order: custom.length }); setTab("pages"); }}><Plus size={12} /> Add menu item (new page)</button>
            </div>
            <p className="mt-2 text-xs text-slate-500">Links with a blank name or address are dropped when you save. Remember to press “Save header &amp; menu”.</p>
          </section>
          <button className={primary} disabled={saving} onClick={() => save({ config }, "Header and menu saved")}>{saving ? "Saving…" : "Save header & menu"}</button>
        </>
      )}

      {tab === "pages" && !editing && (
        <>
          <section className={card}>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-sm font-black uppercase tracking-widest text-[var(--brand-ink,#06054e)]">Your pages</h2>
              <button className={`${primary} inline-flex items-center gap-2`} onClick={() => { setSec(-1); setEditing({ pageId: null, kind: "custom", title: "", menuLabel: "", heading: "", mainLabel: "", html: "", sections: [], published: true, order: custom.length }); }}><Plus size={16} />New page</button>
            </div>
            {ownerType === "association" && (
              <div className="mb-3 rounded-2xl bg-slate-50 p-3 text-xs text-slate-600 ring-1 ring-slate-100">
                The hamburger menu at the top right of the header lists pages set to “Hamburger menu”. <button type="button" className="font-black text-[var(--brand-ink,#06054e)] underline" onClick={() => void addStandard()}>Add the standard About pages</button> (Board Members, Safeguarding &amp; Integrity, Life Members, Judiciary, Annual Reports, Policies &amp; Governance) as drafts to fill in and publish.
              </div>
            )}
            {custom.length === 0 ? <p className="text-sm text-slate-500">No extra pages yet. A new page gets its own menu item.</p> : (
              <ul className="space-y-2">
                {custom.map((p) => (
                  <li key={p.pageId} className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3 ring-1 ring-slate-100">
                    <div className="min-w-0"><p className="truncate font-bold text-slate-800">{p.title}</p><p className="text-xs text-slate-500">{p.placement === "more" ? `Hamburger menu${p.group ? ` · ${p.group}` : ""}` : "Menu"}: {p.menuLabel} · {p.published ? "Published" : "Draft"}</p></div>
                    <div className="flex shrink-0 gap-2">
                      <button className="rounded-lg bg-white px-3 py-1.5 text-xs font-black uppercase ring-1 ring-slate-300" onClick={() => { setSec(-1); setEditing({ pageId: p.pageId, kind: "custom", title: p.title, menuLabel: p.menuLabel, heading: p.heading ?? "", mainLabel: p.mainLabel ?? "", html: p.html, sections: p.sections ?? [], published: p.published, order: p.order, placement: p.placement, group: p.group }); }}>Edit</button>
                      <button aria-label={`Delete ${p.title}`} className="rounded-lg p-2 text-rose-600 hover:bg-rose-50" onClick={() => removePage(p)}><Trash2 size={16} /></button>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </section>
          <section className={card}>
            <h2 className="mb-1 text-sm font-black uppercase tracking-widest text-[var(--brand-ink,#06054e)]">Standard pages</h2>
            <p className="mb-3 text-xs text-slate-500">Add your own text and extra buttons to any menu page. Teams, news, fixtures, events and results still appear automatically below it.</p>
            <ul className="space-y-2">
              {kind.builtins.map((k) => {
                const row = builtin(k);
                return (
                  <li key={k} className="flex items-center justify-between gap-3 rounded-2xl bg-slate-50 px-4 py-3 ring-1 ring-slate-100">
                    <div><p className="font-bold text-slate-800">{BUILTIN_TITLES[k]}</p><p className="text-xs text-slate-500">{row?.html || row?.sections?.length ? (row.published ? "Your text is showing" : "Draft") : "Using the standard content"}</p></div>
                    <button className="rounded-lg bg-white px-3 py-1.5 text-xs font-black uppercase ring-1 ring-slate-300" onClick={() => { setSec(-1); setEditing({ pageId: `builtin-${k}`, kind: "builtin", key: k, title: BUILTIN_TITLES[k], menuLabel: "", heading: row?.heading ?? "", mainLabel: row?.mainLabel ?? "", html: row?.html ?? "", sections: row?.sections ?? [], published: row?.published ?? true, order: 0 }); }}>Edit</button>
                  </li>
                );
              })}
            </ul>
          </section>
        </>
      )}

      {tab === "pages" && editing && (
        <section className={`${card} space-y-4`}>
          <h2 className="text-sm font-black uppercase tracking-widest text-[var(--brand-ink,#06054e)]">{editing.kind === "builtin" ? editing.title : editing.pageId ? "Edit page" : "New page"}</h2>
          {editing.kind === "custom" && (
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="text-xs font-bold text-slate-600">Page title<input className={`${input} mt-1`} value={editing.title} maxLength={120} onChange={(e) => setEditing({ ...editing, title: e.target.value })} /></label>
              <label className="text-xs font-bold text-slate-600">Menu name<input className={`${input} mt-1`} value={editing.menuLabel} maxLength={MAX_LABEL} placeholder={editing.title.slice(0, MAX_LABEL) || "Shown in the menu"} onChange={(e) => setEditing({ ...editing, menuLabel: e.target.value })} /></label>
              {ownerType === "association" && (
                <>
                  <label className="text-xs font-bold text-slate-600">Where it appears
                    <select className={`${input} mt-1`} value={editing.placement ?? "menu"} onChange={(e) => setEditing({ ...editing, placement: e.target.value as "menu" | "more" })}>
                      <option value="menu">In the site menu</option>
                      <option value="more">Hamburger menu (top right of the header)</option>
                    </select>
                  </label>
                  {editing.placement === "more" && <label className="text-xs font-bold text-slate-600">Heading in the hamburger menu<input className={`${input} mt-1`} value={editing.group ?? ""} maxLength={30} placeholder="About" onChange={(e) => setEditing({ ...editing, group: e.target.value })} /></label>}
                </>
              )}
            </div>
          )}
          <div className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-100">
            <p className="mb-2 text-xs font-bold text-slate-600">Buttons under the heading change the content in the middle of the page. “{editing.kind === "custom" ? (editing.title || "Page") : BUILTIN_TITLES[editing.key ?? ""] ?? "Page"}” is the main content; add buttons such as History or Honour board.</p>
            <div className="flex flex-wrap items-center gap-2">
              <button type="button" className={`rounded-full px-4 py-1.5 text-xs font-black uppercase ${sec === -1 ? "bg-[var(--brand-frame,#06054e)] text-white" : "bg-white ring-1 ring-slate-300"}`} onClick={() => setSec(-1)}>{editing.mainLabel.trim() || (editing.kind === "custom" ? editing.title || "Main" : MAIN_DEFAULTS[editing.key ?? ""] ?? "Main")}</button>
              {editing.sections.map((s, i) => (
                <button key={s.id || i} type="button" className={`rounded-full px-4 py-1.5 text-xs font-black uppercase ${sec === i ? "bg-[var(--brand-frame,#06054e)] text-white" : "bg-white ring-1 ring-slate-300"}`} onClick={() => setSec(i)}>{s.label || "(unnamed)"}</button>
              ))}
              {editing.sections.length < 8 && (
                <button type="button" className="inline-flex items-center gap-1 rounded-full border border-dashed border-slate-400 px-3 py-1.5 text-xs font-bold text-slate-600 hover:bg-white" onClick={() => { setEditing({ ...editing, sections: [...editing.sections, { id: "", label: "New button", heading: "", html: "" }] }); setSec(editing.sections.length); }}><Plus size={12} /> Add button</button>
              )}
            </div>
            <label className="mt-3 block text-xs font-bold text-slate-600">
              Banner heading (the big title in the coloured banner) {sec >= 0 && editing.sections[sec] ? `when “${editing.sections[sec].label || "this button"}” is chosen` : "for the main content"}
              <input className={`${input} mt-1 w-full max-w-md`} maxLength={80}
                placeholder={sec >= 0 && editing.sections[sec] ? `Blank shows the button name: ${editing.sections[sec].label || "…"}` : "Blank shows the usual page heading"}
                value={sec >= 0 && editing.sections[sec] ? editing.sections[sec].heading ?? "" : editing.heading}
                onChange={(e) => setEditing(sec >= 0 && editing.sections[sec] ? { ...editing, sections: editing.sections.map((x, i) => (i === sec ? { ...x, heading: e.target.value } : x)) } : { ...editing, heading: e.target.value })} />
            </label>
            <p className="mt-2 text-xs text-slate-500">The banner will show: <b className="text-slate-800">{sec >= 0 && editing.sections[sec] ? editing.sections[sec].heading?.trim() || editing.sections[sec].label : editing.heading.trim() || (editing.kind === "custom" ? editing.title : ({ home: data?.club.name, mens: "Men’s teams", womens: "Women’s teams", info: `About ${data?.club.name ?? "the club"}`, shop: `${data?.club.name ?? "Club"} shop`, news: `${data?.club.name ?? "Club"} news`, fixtures: `${data?.club.name ?? "Club"} fixtures`, events: `${data?.club.name ?? "Club"} events`, join: `${data?.club.name ?? "Club"} join`, contact: `${data?.club.name ?? "Club"} contact` } as Record<string, string | undefined>)[editing.key ?? ""] ?? "the usual heading")}</b> (remember to Save the page)</p>
            {sec === -1 && (
              <label className="mt-3 block text-xs font-bold text-slate-600">Button name (blank keeps “{editing.kind === "custom" ? editing.title || "Main" : MAIN_DEFAULTS[editing.key ?? ""] ?? "Main"}”)
                <input className={`${input} mt-1 w-56`} value={editing.mainLabel} maxLength={30} placeholder="e.g. Welcome" onChange={(e) => setEditing({ ...editing, mainLabel: e.target.value })} />
              </label>
            )}
            {sec >= 0 && editing.sections[sec] && (
              <div className="mt-3 flex flex-wrap items-end gap-2">
                <label className="text-xs font-bold text-slate-600">Button name<input className={`${input} mt-1 w-56`} value={editing.sections[sec].label} maxLength={MAX_LABEL} onChange={(e) => setEditing({ ...editing, sections: editing.sections.map((s, i) => (i === sec ? { ...s, label: e.target.value } : s)) })} /></label>
                <button type="button" disabled={sec === 0} className="rounded-lg px-3 py-2 text-xs font-bold ring-1 ring-slate-300 disabled:opacity-40" onClick={() => { const a = [...editing.sections]; [a[sec - 1], a[sec]] = [a[sec], a[sec - 1]]; setEditing({ ...editing, sections: a }); setSec(sec - 1); }}>← Move left</button>
                <button type="button" disabled={sec === editing.sections.length - 1} className="rounded-lg px-3 py-2 text-xs font-bold ring-1 ring-slate-300 disabled:opacity-40" onClick={() => { const a = [...editing.sections]; [a[sec + 1], a[sec]] = [a[sec], a[sec + 1]]; setEditing({ ...editing, sections: a }); setSec(sec + 1); }}>Move right →</button>
                <button type="button" className="inline-flex items-center gap-1 rounded-lg px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50" onClick={async () => { if ((await askConfirm(`Remove the “${editing.sections[sec].label}” button and its content?`))) { setEditing({ ...editing, sections: editing.sections.filter((_, i) => i !== sec) }); setSec(-1); } }}><Trash2 size={13} /> Remove button</button>
              </div>
            )}
          </div>
          {sec === -1 || !editing.sections[sec]
            ? <SiteHtmlEditor key={`${editing.pageId ?? "new"}-main`} value={editing.html} imageCategory={`${uploadBase}/site`} onChange={(html) => setEditing((cur) => (cur ? { ...cur, html } : cur))} />
            : <SiteHtmlEditor key={`${editing.pageId ?? "new"}-${sec}-${editing.sections[sec].id || "n"}`} value={editing.sections[sec].html} imageCategory={`${uploadBase}/site`} onChange={(html) => setEditing((cur) => (cur ? { ...cur, sections: cur.sections.map((s, i) => (i === sec ? { ...s, html } : s)) } : cur))} />}
          <label className="flex items-center gap-2 text-sm font-bold text-slate-700"><input type="checkbox" checked={editing.published} onChange={(e) => setEditing({ ...editing, published: e.target.checked })} />Published (untick to keep it as a draft)</label>
          <div className="flex flex-wrap gap-2">
            <button className={primary} disabled={saving} onClick={savePage}>{saving ? "Saving…" : "Save page"}</button>
            <button className="rounded-xl border border-slate-300 px-5 py-2.5 text-sm font-bold" onClick={() => setEditing(null)}>Cancel</button>
            {editing.pageId && builtin(editing.key ?? "") && editing.kind === "builtin" && <button className="ml-auto rounded-xl px-4 py-2.5 text-sm font-bold text-rose-600 hover:bg-rose-50" onClick={() => removePage(builtin(editing.key!)!)}>Use standard content</button>}
          </div>
        </section>
      )}

      {tab === "sponsors" && (
        <section className={card}>
          <h2 className="mb-1 text-sm font-black uppercase tracking-widest text-[var(--brand-ink,#06054e)]">Sponsors</h2>
          <p className="mb-3 text-xs text-slate-500">Shown in the left sidebar on every page of your site. Add a logo and a link for each sponsor.</p>
          <ClubPartnersEditor partners={sponsors} onChangePartners={setSponsors} clubId={data.club.id} uploadCategory={`${uploadBase}/partners`} isEdit owner={{ type: noun, id: data.club.id }} />
          <button className={`${primary} mt-4`} disabled={saving} onClick={() => save({ sponsors: sponsors.filter((s) => s.name.trim()) }, "Sponsors saved")}>{saving ? "Saving…" : "Save sponsors"}</button>
        </section>
      )}
    </div>
  );
}
