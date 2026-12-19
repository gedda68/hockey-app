"use client";

import { askConfirm } from "@/lib/ui/dialogs";
import { useCallback, useEffect, useState } from "react";
import Image from "next/image";
import { HOME_GALLERY_CATEGORY } from "@/lib/constants/homeGallery";
import {
  MAX_ITEMS_PER_TILE,
  MAX_TILES,
  TILE_GRADIENTS,
  videoEmbedUrl,
  type GalleryItem,
  type GalleryTile,
} from "@/lib/gallery/tiles";
import BackLink from "@/components/ui/BackLink";

type Row = { filename: string; url: string };

const STANDARD = ["Premier division", "Junior finals", "Community day", "Representative", "Women's league", "Umpire development", "Club hockey"];
const uid = () => Math.random().toString(36).slice(2, 10);

export default function HomeGalleryAdminPage() {
  const [scopeKey, setScopeKey] = useState("platform");
  const [scopeLocked, setScopeLocked] = useState(false);
  const [tiles, setTiles] = useState<GalleryTile[]>([]);
  const [configured, setConfigured] = useState(false);
  const [library, setLibrary] = useState<Row[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const [videoLink, setVideoLink] = useState<Record<string, string>>({});

  const load = useCallback(async (scope?: string | null) => {
    setLoading(true);
    setError(null);
    try {
      const q = scope ? `?scope=${encodeURIComponent(scope)}` : "";
      const [t, g] = await Promise.all([
        fetch(`/api/admin/home-gallery/tiles${q}`, { credentials: "include" }),
        fetch(`/api/admin/home-gallery${q}`, { credentials: "include" }),
      ]);
      if (!t.ok) throw new Error((await t.json().catch(() => ({}))).error || t.statusText);
      const td = await t.json();
      const gd = g.ok ? await g.json() : { images: [] };
      setTiles(td.tiles ?? []);
      setConfigured(Boolean(td.configured));
      setScopeKey(td.scopeKey ?? "platform");
      setScopeLocked(Boolean(gd.scopeLocked));
      setLibrary(gd.images ?? []);
      setDirty(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Failed to load");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void load(null); }, [load]);

  const edit = (fn: (t: GalleryTile[]) => GalleryTile[]) => { setTiles(fn); setDirty(true); setNote(null); };
  const patchTile = (id: string, p: Partial<GalleryTile>) => edit((ts) => ts.map((t) => (t.id === id ? { ...t, ...p } : t)));
  const setItems = (id: string, fn: (i: GalleryItem[]) => GalleryItem[]) =>
    edit((ts) => ts.map((t) => (t.id === id ? { ...t, items: fn(t.items).slice(0, MAX_ITEMS_PER_TILE) } : t)));
  const move = <T,>(arr: T[], i: number, d: number) => {
    const j = i + d;
    if (j < 0 || j >= arr.length) return arr;
    const a = [...arr];
    [a[i], a[j]] = [a[j], a[i]];
    return a;
  };

  const addTile = (title = "New tile") =>
    edit((ts) => (ts.length >= MAX_TILES ? ts : [...ts, { id: uid(), title, gradient: TILE_GRADIENTS[ts.length % TILE_GRADIENTS.length], items: [] }]));

  const uploadInto = async (tileId: string, files: File[]) => {
    const allowed = new Set(["image/jpeg", "image/jpg", "image/png", "image/gif", "image/webp"]);
    setBusy(tileId);
    setError(null);
    const failures: string[] = [];
    const added: GalleryItem[] = [];
    for (const file of files) {
      if (!allowed.has(file.type)) { failures.push(`${file.name}: not a photo type`); continue; }
      if (file.size > 5 * 1024 * 1024) { failures.push(`${file.name}: over 5MB`); continue; }
      const fd = new FormData();
      fd.append("file", file);
      fd.append("category", `${HOME_GALLERY_CATEGORY}/${scopeKey}`);
      try {
        const res = await fetch("/api/admin/upload/image", { method: "POST", body: fd, credentials: "include" });
        const d = await res.json().catch(() => ({}));
        if (res.ok && typeof d.url === "string") added.push({ id: uid(), type: "image", url: d.url });
        else failures.push(`${file.name}: ${typeof d.error === "string" ? d.error : "failed"}`);
      } catch { failures.push(`${file.name}: network error`); }
    }
    if (added.length) setItems(tileId, (i) => [...i, ...added]);
    if (failures.length) setError(failures.slice(0, 3).join(" · "));
    setBusy(null);
  };

  const addVideo = (tileId: string) => {
    const link = (videoLink[tileId] ?? "").trim();
    if (!videoEmbedUrl(link)) { setError("Paste a YouTube or Vimeo link (https://…)."); return; }
    setError(null);
    setItems(tileId, (i) => [...i, { id: uid(), type: "video", url: link }]);
    setVideoLink((v) => ({ ...v, [tileId]: "" }));
  };

  const save = async () => {
    setBusy("save");
    setError(null);
    try {
      const res = await fetch("/api/admin/home-gallery/tiles", {
        method: "PUT",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tiles, scope: scopeKey }),
      });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(d.error || "Save failed");
      setTiles(d.tiles ?? tiles);
      setConfigured(true);
      setDirty(false);
      setNote("Saved. The home page now shows these tiles.");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Save failed");
    } finally {
      setBusy(null);
    }
  };

  const used = new Set(tiles.flatMap((t) => t.items.map((i) => i.url)));
  const unused = library.filter((l) => !used.has(l.url));
  const unusedCount = unused.length;
  const btn = "rounded-lg border border-slate-300 bg-white px-2.5 py-1 text-xs font-bold text-slate-700 hover:bg-slate-50 disabled:opacity-40";

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <BackLink href="/admin/dashboard">Dashboard</BackLink>
      <h1 className="mt-4 text-2xl font-black uppercase text-slate-900">Home page gallery</h1>
      <p className="mt-2 text-sm text-slate-600">
        Each tile is a topic under the big picture on the home page. Add photos and movies to a tile; with more than one,
        visitors get arrows to move between them. A tile with nothing in it is not shown.
      </p>

      {!scopeLocked && (
        <div className="mt-4 rounded-2xl border border-amber-200 bg-amber-50/80 p-4">
          <label className="mb-2 block text-xs font-bold uppercase text-amber-900">Gallery scope (super-admin)</label>
          <div className="flex flex-wrap items-center gap-2">
            <input value={scopeKey} onChange={(e) => setScopeKey(e.target.value.trim() || "platform")} className="min-w-[200px] flex-1 rounded-lg border border-amber-300 px-3 py-2 font-mono text-sm" />
            <button type="button" onClick={() => void load(scopeKey)} className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-bold text-white hover:bg-amber-700">Load scope</button>
          </div>
        </div>
      )}

      {!loading && (!configured || tiles.length === 0) && (
        <div className="mt-4 rounded-2xl border border-indigo-200 bg-indigo-50 p-4 text-sm text-indigo-950">
          {!configured
            ? "Tiles aren't set up for this site yet, so the home page still shows the older random gallery. Add your tiles and photos below, then Save to switch over."
            : "There are no tiles at the moment, so the home page shows no gallery tiles."}
          {tiles.length === 0 && (
            <>
              <p className="mt-2">The tiles you see on the home page today (Club hockey, Premier division and so on) are placeholders, not saved tiles. Create them here, then add photos to each:</p>
              <button type="button" className="mt-3 rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-black uppercase text-white" onClick={() => STANDARD.forEach((t) => addTile(t))}>
                Start with the seven standard tiles
              </button>
            </>
          )}
        </div>
      )}

      {!loading && library.length > 0 && (
        <p className="mt-3 text-xs text-slate-600">
          You have {library.length} photo{library.length === 1 ? "" : "s"} uploaded earlier
          {unusedCount > 0 ? ` (${unusedCount} not in a tile yet). Add them to a tile with "Add an earlier upload".` : "."}
        </p>
      )}

      {error && <div role="alert" className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm font-semibold text-red-800">{error}</div>}
      {note && <div role="status" className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800">{note}</div>}

      {loading ? <p className="mt-6 text-sm text-slate-500">Loading…</p> : (
        <>
          <ul className="mt-6 space-y-5">
            {tiles.map((t, ti) => (
              <li key={t.id} className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
                <div className="flex flex-wrap items-end gap-3">
                  <label className="min-w-[180px] flex-1 text-xs font-bold uppercase text-slate-500">Tile name
                    <input value={t.title} maxLength={60} onChange={(e) => patchTile(t.id, { title: e.target.value })} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-semibold normal-case text-slate-900" />
                  </label>
                  <label className="min-w-[160px] flex-1 text-xs font-bold uppercase text-slate-500">Small heading (optional)
                    <input value={t.subtitle ?? ""} maxLength={60} onChange={(e) => patchTile(t.id, { subtitle: e.target.value })} className="mt-1 block w-full rounded-lg border border-slate-300 px-3 py-2 text-sm normal-case text-slate-900" />
                  </label>
                  <div className="flex gap-1">
                    <button type="button" className={btn} disabled={ti === 0} onClick={() => edit((ts) => move(ts, ti, -1))} aria-label="Move tile earlier">↑</button>
                    <button type="button" className={btn} disabled={ti === tiles.length - 1} onClick={() => edit((ts) => move(ts, ti, 1))} aria-label="Move tile later">↓</button>
                    <button type="button" className={`${btn} !text-red-700`} onClick={async () => { if ((await askConfirm(`Remove the tile "${t.title}"? Its photos stay in your uploads.`))) edit((ts) => ts.filter((x) => x.id !== t.id)); }}>Remove tile</button>
                  </div>
                </div>

                {t.items.length === 0 ? (
                  <p className="mt-3 rounded-lg bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-900">Nothing in this tile yet, so it won&apos;t show on the home page.</p>
                ) : (
                  <ul className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
                    {t.items.map((it, ii) => (
                      <li key={it.id} className="overflow-hidden rounded-xl border border-slate-200 bg-slate-50">
                        <div className="relative aspect-[4/3] bg-slate-200">
                          {it.type === "image" ? (
                            <Image src={it.url} alt="" fill className="object-cover" sizes="200px" />
                          ) : (
                            <div className="flex h-full items-center justify-center bg-slate-900 text-3xl text-white" aria-label="Video">▶</div>
                          )}
                          {ii === 0 && <span className="absolute left-1 top-1 rounded bg-yellow-400 px-1.5 text-[10px] font-black uppercase text-slate-900">Cover</span>}
                        </div>
                        <div className="space-y-1.5 p-2">
                          <input value={it.caption ?? ""} maxLength={120} placeholder="Caption (optional)" onChange={(e) => setItems(t.id, (items) => items.map((x) => (x.id === it.id ? { ...x, caption: e.target.value } : x)))} className="w-full rounded border border-slate-300 px-2 py-1 text-xs" />
                          <div className="flex gap-1">
                            <button type="button" className={btn} disabled={ii === 0} onClick={() => setItems(t.id, (items) => move(items, ii, -1))} aria-label="Move earlier">←</button>
                            <button type="button" className={btn} disabled={ii === t.items.length - 1} onClick={() => setItems(t.id, (items) => move(items, ii, 1))} aria-label="Move later">→</button>
                            <button type="button" className={`${btn} ml-auto !text-red-700`} onClick={() => setItems(t.id, (items) => items.filter((x) => x.id !== it.id))}>Remove</button>
                          </div>
                        </div>
                      </li>
                    ))}
                  </ul>
                )}

                <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-slate-100 pt-3">
                  <label className="cursor-pointer rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-black uppercase text-white hover:bg-indigo-700">
                    {busy === t.id ? "Uploading…" : "Add photos"}
                    <input type="file" multiple accept="image/jpeg,image/png,image/gif,image/webp" disabled={busy === t.id} className="sr-only"
                      onChange={(e) => { const f = Array.from(e.target.files ?? []); e.target.value = ""; if (f.length) void uploadInto(t.id, f); }} />
                  </label>
                  <input value={videoLink[t.id] ?? ""} onChange={(e) => setVideoLink((v) => ({ ...v, [t.id]: e.target.value }))} placeholder="Paste a YouTube or Vimeo link" aria-label={`Video link for ${t.title}`} className="min-w-[200px] flex-1 rounded-lg border border-slate-300 px-3 py-1.5 text-xs" />
                  <button type="button" className={btn} onClick={() => addVideo(t.id)}>Add video</button>
                  {unused.length > 0 && (
                    <select aria-label={`Add an earlier upload to ${t.title}`} value="" className="rounded-lg border border-slate-300 px-2 py-1.5 text-xs"
                      onChange={(e) => { const url = e.target.value; if (url) setItems(t.id, (i) => [...i, { id: uid(), type: "image", url }]); }}>
                      <option value="">Add an earlier upload…</option>
                      {unused.map((u) => <option key={u.url} value={u.url}>{u.filename}</option>)}
                    </select>
                  )}
                </div>
              </li>
            ))}
          </ul>

          <div className="sticky bottom-3 mt-6 flex flex-wrap items-center gap-3 rounded-2xl border border-slate-200 bg-white/95 p-3 shadow-lg backdrop-blur">
            <button type="button" className={btn} disabled={tiles.length >= MAX_TILES} onClick={() => addTile()}>+ Add tile</button>
            <span className="text-xs text-slate-500">{dirty ? "You have changes that aren't saved yet." : "All changes saved."}</span>
            <button type="button" onClick={() => void save()} disabled={!dirty || busy === "save"} className="ml-auto rounded-xl bg-emerald-600 px-5 py-2 text-sm font-black uppercase text-white hover:bg-emerald-700 disabled:opacity-40">
              {busy === "save" ? "Saving…" : "Save"}
            </button>
          </div>
        </>
      )}
    </div>
  );
}
