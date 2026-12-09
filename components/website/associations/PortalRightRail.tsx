"use client";

// The right-hand rail on every association page: News / Events / Nominations in one tabbed card, and the Ladder
// with a type-ahead for the division.

import { useEffect, useState } from "react";
import Link from "next/link";
import DivisionCombobox from "@/components/website/home/DivisionCombobox";
import type { PortalNews } from "@/lib/public/portalFrame";
import type { SiteEvent, SiteNomination } from "@/lib/public/clubSite";

type Tab = "news" | "events" | "nominations";
type LadderRow = { pos: number; name: string; icon: string | null; p: number; pts: number };

const fmt = (iso?: string, opts: Intl.DateTimeFormatOptions = { day: "numeric", month: "short" }) => {
  if (!iso) return "";
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? "" : d.toLocaleDateString("en-AU", opts);
};

function Logo({ src, name }: { src?: string | null; name: string }) {
  return (
    <span className="flex h-6 w-6 shrink-0 items-center justify-center overflow-hidden rounded-full bg-slate-100 text-[10px] font-black text-slate-500">
      {src && /^(\/|https?:)/.test(src)
        // eslint-disable-next-line @next/next/no-img-element -- club logo URL
        ? <img src={src} alt="" className="h-full w-full object-contain" />
        : name.charAt(0)}
    </span>
  );
}

function LadderCard({ ladders }: { ladders: { id: string; label: string }[] }) {
  const [pick, setPick] = useState<string | null>(null);
  const id = pick && ladders.some((l) => l.id === pick) ? pick : (ladders[0]?.id ?? null);
  const [res, setRes] = useState<{ id: string; rows: LadderRow[] | null } | null>(null);

  useEffect(() => {
    if (!id) return;
    let live = true;
    fetch(`/api/public/ladder?seasonCompetitionId=${encodeURIComponent(id)}`)
      .then((r) => (r.ok ? r.json() : Promise.reject()))
      .then((j) => { if (live) setRes({ id, rows: j.rows ?? [] }); })
      .catch(() => { if (live) setRes({ id, rows: null }); });
    return () => { live = false; };
  }, [id]);

  const current = res?.id === id ? res : null;
  const rows = current?.rows ?? null;
  const err = current !== null && current.rows === null;
  const choose = (v: string) => setPick(v);
  const label = ladders.find((l) => l.id === id)?.label;

  return (
    <section className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm" aria-label="Ladder">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-black uppercase tracking-tight text-[var(--brand-ink)]">Ladder</h2>
        <Link href={id ? `/competitions/standings?seasonCompetitionId=${encodeURIComponent(id)}` : "/competitions/standings"} className="text-[10px] font-black uppercase text-slate-500 hover:text-[var(--brand-ink)]">Full ladder →</Link>
      </div>
      {ladders.length === 0 ? (
        <p className="text-sm text-slate-500">Ladders appear once a competition is published.</p>
      ) : (
        <>
          <div className="mb-3 rounded-xl bg-slate-100 p-1"><DivisionCombobox options={ladders} selectedId={id} onSelect={choose} /></div>
          {label && <p className="mb-1 text-[10px] font-black uppercase tracking-widest text-slate-500">{label}</p>}
          {err ? <p className="text-sm text-slate-500">Couldn’t load this ladder.</p>
            : !current ? <p className="text-sm text-slate-400">Loading…</p>
            : rows!.length === 0 ? <p className="text-sm text-slate-500">No results yet.</p>
            : (
              <table className="w-full text-xs">
                <thead><tr className="text-left text-[9px] font-black uppercase text-slate-400"><th className="py-1 pr-1">#</th><th className="py-1">Team</th><th className="py-1 text-right">P</th><th className="py-1 text-right">Pts</th></tr></thead>
                <tbody>
                  {rows!.slice(0, 8).map((r) => (
                    <tr key={r.pos + r.name} className="border-t border-slate-100">
                      <td className="py-1.5 pr-1 font-bold text-slate-500">{r.pos}</td>
                      <td className="py-1.5"><span className="flex items-center gap-2"><Logo src={r.icon} name={r.name} /><span className="truncate font-bold text-slate-800">{r.name}</span></span></td>
                      <td className="py-1.5 text-right text-slate-600">{r.p}</td>
                      <td className="py-1.5 text-right font-black text-[var(--brand-ink)]">{r.pts}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
        </>
      )}
    </section>
  );
}

export default function PortalRightRail({ news, events, nominations, ladders }: { news: PortalNews[]; events: SiteEvent[]; nominations: SiteNomination[]; ladders: { id: string; label: string }[] }) {
  const [tab, setTab] = useState<Tab>(nominations.length ? "nominations" : "news");
  const tabs: { key: Tab; label: string; count: number }[] = [
    { key: "news", label: "News", count: news.length }, { key: "events", label: "Events", count: events.length }, { key: "nominations", label: "Nominations", count: nominations.length },
  ];
  const item = "block rounded-xl border border-slate-100 bg-slate-50/80 px-3 py-2 hover:border-[var(--brand-ink)]/20 hover:bg-white";
  return (
    <div className="space-y-4">
      <section className="rounded-2xl border border-slate-200 bg-white p-3 shadow-sm" aria-label="News, events and nominations">
        <div role="tablist" className="mb-3 flex gap-1 rounded-xl bg-slate-100 p-1">
          {tabs.map((t) => (
            <button key={t.key} role="tab" aria-selected={tab === t.key} onClick={() => setTab(t.key)}
              className={`flex-1 rounded-lg px-1.5 py-1.5 text-[10px] font-black uppercase tracking-wide ${tab === t.key ? "bg-[var(--brand-primary)] text-[var(--brand-on-primary)]" : "text-slate-600 hover:bg-white"}`}>
              {t.label}{t.count > 0 && <span className={`ml-1 rounded-full px-1.5 ${t.key === "nominations" && tab !== t.key ? "bg-[var(--brand-accent)] text-[var(--brand-on-accent)]" : "bg-white/25"}`}>{t.count}</span>}
            </button>
          ))}
        </div>
        <ul className="max-h-72 space-y-2 overflow-y-auto pr-0.5">
          {tab === "news" && (news.length === 0 ? <li className="text-sm text-slate-500">News and updates will appear here.</li> : news.map((n) => (
            <li key={n.id}><Link href={`/news/${encodeURIComponent(n.id)}`} className={item}><span className="block text-[10px] font-bold uppercase text-slate-400">{fmt(n.date)}</span><span className="line-clamp-2 text-sm font-bold text-slate-800">{n.title}</span></Link></li>
          )))}
          {tab === "events" && (events.length === 0 ? <li className="text-sm text-slate-500">No upcoming events.</li> : events.map((e) => (
            <li key={e.id}><Link href={`/competitions/events/${encodeURIComponent(e.slug || e.id)}`} className={item}><span className="block text-[10px] font-bold uppercase text-slate-400">{fmt(e.start, { weekday: "short", day: "numeric", month: "short" })}{e.location ? ` · ${e.location}` : ""}</span><span className="line-clamp-2 text-sm font-bold text-slate-800">{e.title}</span></Link></li>
          )))}
          {tab === "nominations" && (nominations.length === 0 ? <li className="text-sm text-slate-500">No nominations are open right now.</li> : nominations.map((n) => (
            <li key={n.id}><Link href="/nominate" className={item}><span className="block text-[10px] font-bold uppercase text-amber-600">Closes {fmt(n.closeDate)}</span><span className="line-clamp-2 text-sm font-bold text-slate-800">{n.title}</span>{n.scopeName && <span className="text-[11px] text-slate-500">{n.scopeName}</span>}</Link></li>
          )))}
        </ul>
      </section>
      <LadderCard ladders={ladders} />
    </div>
  );
}
