"use client";
// Pool / division ladders for a representative tournament: a compact view (R, Team, GP, W, WD, LD, L, GD, P) and an
// extended view with goals for and against and a footer. The shootout columns only appear when the tournament uses shootouts.
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { Download } from "lucide-react";
import type { Ladder, LadderMeta, LadderRow } from "@/lib/tournaments/ladders";
import type { PointsSystem } from "@/lib/competitions/pointsSystem";

export interface LadderBundleView { ladders: Ladder[]; meta?: LadderMeta; points?: PointsSystem; shootouts?: boolean; title?: string; knockoutTieBreak?: string; formAndNext?: boolean }

type Col = { key: string; compact: string; extended: string; get: (r: LadderRow) => number };
function columns(shootouts: boolean): Col[] {
  return [
    { key: "p", compact: "GP", extended: "Played", get: (r) => r.p },
    { key: "w", compact: "W", extended: "Wins", get: (r) => r.w },
    ...(shootouts
      ? [{ key: "sw", compact: "WD", extended: "SO Win", get: (r: LadderRow) => r.sw }, { key: "sl", compact: "LD", extended: "SO Loss", get: (r: LadderRow) => r.sl }]
      : [{ key: "d", compact: "D", extended: "Draws", get: (r: LadderRow) => r.d }]),
    { key: "l", compact: "L", extended: "Losses", get: (r) => r.l },
    { key: "gf", compact: "GF", extended: "Goals For", get: (r) => r.gf },
    { key: "ga", compact: "GA", extended: "Goals Against", get: (r) => r.ga },
    { key: "gd", compact: "GD", extended: "Goal Difference", get: (r) => r.gd },
    { key: "pts", compact: "P", extended: "Points", get: (r) => r.pts },
  ];
}
const compactCols = (c: Col[]) => c.filter((x) => x.key !== "gf" && x.key !== "ga");

/** "Points awarded for Wins: 4, Shootout Wins: 2, Shootout Losses: 1, Losses: 0" */
export function pointsLine(p: PointsSystem, shootouts: boolean): string {
  return shootouts
    ? `Points awarded for Wins: ${p.pointsWin}, Shootout Wins: ${p.pointsShootoutWin}, Shootout Losses: ${p.pointsShootoutLoss}, Losses: ${p.pointsLoss}`
    : `Points awarded for Wins: ${p.pointsWin}, Draws: ${p.pointsDraw}, Losses: ${p.pointsLoss}`;
}
export function progressLine(m?: LadderMeta): string | null {
  if (!m || !m.gamesPlayed) return null;
  const date = m.asOf ? new Date(`${m.asOf}T00:00:00Z`).toLocaleDateString("en-AU", { day: "numeric", month: "long", timeZone: "UTC" }) : null;
  return `${m.day ? `Day ${m.day} after ` : "After "}${m.gamesPlayed} game${m.gamesPlayed === 1 ? "" : "s"} played${date ? ` - ${date}` : ""}`;
}

async function downloadPdf(b: LadderBundleView, l: Ladder, cols: Col[]) {
  const { exportToPdf } = await import("@/lib/export");
  const rows = l.rows.map((r) => ({ pos: r.pos, team: r.teamName, ...Object.fromEntries(cols.map((c) => [c.key, c.get(r)])) }));
  const sub = [progressLine(b.meta), b.points ? pointsLine(b.points, Boolean(b.shootouts)) : null].filter(Boolean).join("  |  ");
  await exportToPdf(rows, [{ header: "Rank", key: "pos" }, { header: "Team", key: "team" }, ...cols.map((c) => ({ header: c.extended, key: c.key }))], `${(b.title || "tournament").replace(/\W+/g, "-")}-${l.label.replace(/\W+/g, "-")}-standings`, { title: `${b.title ? `${b.title} – ` : ""}${l.label} standings`, subtitle: sub, orientation: "landscape" });
}

const FORM_STYLE: Record<string, string> = { W: "bg-emerald-600 text-white", D: "bg-slate-200 text-slate-700", L: "bg-red-600 text-white" };
function FormDots({ form }: { form: ("W" | "D" | "L")[] }) {
  if (!form.length) return <span className="text-slate-300">–</span>;
  return <span className="flex items-center justify-center gap-1" aria-label={`Last results: ${form.join(", ")}`}>{form.map((f, i) => <span key={i} className={`flex h-6 w-6 items-center justify-center rounded-full text-[11px] font-black ${FORM_STYLE[f]}`}>{f}</span>)}</span>;
}

export default function RepLadders({ bundle }: { bundle?: LadderBundleView | null }) {
  const [extended, setExtended] = useState(false);
  if (!bundle?.ladders?.length) return null;
  const all = columns(Boolean(bundle.shootouts));
  const cols = extended ? all : compactCols(all);
  const progress = progressLine(bundle.meta);
  return (
    <section className="space-y-4" aria-label="Ladders">
      <div className="flex items-center justify-between">
        <h2 className="text-xs font-black uppercase tracking-widest text-slate-400">Standings</h2>
        <div className="flex rounded-xl border-2 border-slate-200 bg-white p-0.5">
          {([false, true] as const).map((v) => (
            <button key={String(v)} type="button" onClick={() => setExtended(v)} className={`rounded-lg px-3 py-1 text-[11px] font-black uppercase ${extended === v ? "bg-[var(--brand-frame,#06054e)] text-white" : "text-slate-600"}`}>{v ? "Extended" : "Compact"}</button>
          ))}
        </div>
      </div>
      <div className={extended ? "space-y-6" : "grid gap-4 lg:grid-cols-2"}>
        {bundle.ladders.map((l) => (
          <div key={l.key} className="overflow-hidden rounded-2xl border-2 border-slate-100 bg-white">
            <div className="flex items-center justify-between bg-[var(--brand-frame,#06054e)] px-4 py-2 text-white">
              <p className="text-sm font-black">{extended ? "Pool Standings" : l.label}</p>
              {extended && <button type="button" onClick={() => void downloadPdf(bundle, l, all)} className="flex items-center gap-1 rounded-lg bg-emerald-600 px-3 py-1 text-xs font-black"><Download size={12} /> PDF</button>}
            </div>
            {extended && <p className="px-4 pt-3 text-base font-semibold text-slate-500">{l.label}</p>}
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs font-black text-slate-700"><tr className="border-b-2 border-slate-100"><th className="px-3 py-2 text-left">{extended ? "Rank" : "R"}</th><th className="px-2 text-left">Team</th>{cols.map((c) => <th key={c.key} className="px-3 text-right">{extended ? c.extended : c.compact}</th>)}{extended && bundle.formAndNext && <><th className="px-3 text-center">Form</th><th className="px-3 text-center">Next</th></>}</tr></thead>
                <tbody>
                  {l.rows.map((r) => (
                    <tr key={r.entryId} className={`border-b font-semibold text-slate-700 ${l.finalsPlaces && r.pos === l.finalsPlaces ? "border-b-2 border-b-emerald-400" : "border-slate-100"}`}>
                      <td className="px-3 py-2"><span className={l.finalsPlaces && r.pos <= l.finalsPlaces ? "font-black text-emerald-700" : ""}>{r.pos}</span>{r.zone && <span title={r.zone === "promotion" ? "In a promotion place" : "In a relegation place"} className={`ml-1 text-xs font-black ${r.zone === "promotion" ? "text-emerald-600" : "text-red-600"}`}><span aria-hidden>{r.zone === "promotion" ? "▲" : "▼"}</span><span className="sr-only">{r.zone === "promotion" ? "Promotion place" : "Relegation place"}</span></span>}</td>
                      <td className="px-2 py-2"><span className="flex items-center gap-2">{!extended && (r.logo ? <Image src={r.logo} alt="" width={32} height={24} unoptimized className="h-6 w-8 object-contain" /> : <span className="h-6 w-8" />)}{r.href ? <Link href={r.href} className="text-sky-700 hover:underline">{r.teamName}</Link> : <span className="text-sky-700">{r.teamName}</span>}{r.level ? <span title="Level with the team beside it after every tie-break; the organisers decide" className="rounded bg-amber-100 px-1 text-[10px] font-black text-amber-700">level</span> : null}</span></td>
                      {cols.map((c) => (
                        <td key={c.key} className={`px-3 text-right ${c.key === "pts" ? "font-black" : ""}`}>
                          {c.get(r)}
                          {c.key === "pts" && r.adjustment ? <span title="Includes a points adjustment decided by the tournament panel" className="ml-1 text-[10px] text-red-600">({r.adjustment > 0 ? "+" : ""}{r.adjustment})</span> : null}
                        </td>
                      ))}
                      {extended && bundle.formAndNext && (
                        <>
                          <td className="px-3 py-2"><FormDots form={r.form ?? []} /></td>
                          <td className="px-3 py-2 text-center">{r.next ? <Link href={r.next.href} title={`${r.next.home ? "vs" : "at"} ${r.next.opponent}${r.next.when ? ` · ${new Date(r.next.when).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}` : ""}`} className="inline-flex">{r.next.logo ? <Image src={r.next.logo} alt={r.next.opponent} width={32} height={32} unoptimized className="h-8 w-8 object-contain" /> : <span className="flex h-8 w-8 items-center justify-center rounded-full bg-slate-100 text-[10px] font-black text-slate-600">{r.next.opponent.slice(0, 3).toUpperCase()}</span>}</Link> : <span className="text-slate-300">–</span>}</td>
                        </>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
              {l.zoneNote && l.rows.some((r) => r.zone) && <p className="px-4 py-2 text-xs font-semibold text-slate-500"><span className="font-black text-emerald-600">▲</span> promotion, <span className="font-black text-red-600">▼</span> relegation. {l.zoneNote}</p>}
            </div>
            {extended && (
              <div className="px-4 py-3 text-right text-sm font-medium text-slate-600">
                {progress && <p>{progress}</p>}
                {bundle.points && <p>{pointsLine(bundle.points, Boolean(bundle.shootouts))}</p>}
                {bundle.knockoutTieBreak ? <p>Drawn finals: {bundle.knockoutTieBreak}</p> : null}
              </div>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
