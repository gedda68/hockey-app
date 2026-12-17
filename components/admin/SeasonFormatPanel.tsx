"use client";

// Season length and finals for one season competition: how many times each team meets the others (which sets the
// number of rounds), and what follows the regular season: nothing, placing games (1st v 2nd, 3rd v 4th ...) or a
// finals series. Saved on the competition; the draw generator and the finals page both use it.
import { useEffect, useState } from "react";
import { PLACING_OPTIONS, SERIES_TEMPLATES, finalsPlanFor, type FinalsFormat } from "@/lib/draw/finals";
import { describeSeasonFormat, finalsProblem, readSeasonFormat } from "@/lib/competitions/seasonFormat";

type Style = "auto" | "none" | "placings" | "series";

export default function SeasonFormatPanel({ url, teamCount, onSaved }: { url: string; teamCount: number; onSaved?: () => void }) {
  const [ready, setReady] = useState(false);
  const [legs, setLegs] = useState<number | null>(null);
  const [style, setStyle] = useState<Style>("auto");
  const [places, setPlaces] = useState(4);
  const [template, setTemplate] = useState<string>("top4_page");
  const [msg, setMsg] = useState("");

  useEffect(() => {
    void (async () => {
      const r = await fetch(url, { credentials: "include" }).catch(() => null);
      const j = r && r.ok ? await r.json().catch(() => null) : null;
      if (!j) return;
      const f = readSeasonFormat(j.seasonFormat);
      setLegs(f.legs);
      if (f.finals) {
        setStyle(f.finals.style);
        if (f.finals.style === "placings") setPlaces(f.finals.places);
        if (f.finals.style === "series") setTemplate(f.finals.template);
      }
      setReady(true);
    })();
  }, [url]);
  if (!ready) return null;

  const finals: FinalsFormat | null = style === "auto" ? null : style === "none" ? { style: "none" } : style === "placings" ? { style: "placings", places } : { style: "series", template: template as never };
  const problem = finalsProblem(teamCount, finals);
  const plan = finalsPlanFor(teamCount, finals);

  async function save() {
    setMsg("");
    const r = await fetch(url, { method: "PATCH", credentials: "include", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seasonFormat: { legs, finals } }) }).catch(() => null);
    if (r?.ok) { setMsg("Saved."); onSaved?.(); }
    else { const j = r ? await r.json().catch(() => ({})) : {}; setMsg(j.error ?? "Could not save that."); }
  }
  const sel = "mt-1 block rounded-lg border border-slate-300 px-2 py-1.5 text-sm";
  return (
    <fieldset className="space-y-3 rounded-xl border border-slate-200 bg-white p-4">
      <legend className="px-1 text-sm font-black text-slate-800">Season length and finals</legend>
      <div className="flex flex-wrap items-end gap-4">
        <label className="text-xs font-bold text-slate-600">Each team plays each other
          <select className={sel} value={legs ?? 0} onChange={(e) => setLegs(Number(e.target.value) || null)}>
            <option value={0}>Automatic (8 or more teams twice, fewer three times)</option>
            {[1, 2, 3, 4].map((n) => <option key={n} value={n}>{n === 1 ? "once" : n === 2 ? "twice" : `${n} times`}</option>)}
          </select>
        </label>
        <label className="text-xs font-bold text-slate-600">After the regular season
          <select className={sel} value={style} onChange={(e) => setStyle(e.target.value as Style)}>
            <option value="auto">Automatic (top 5 from 10 teams, otherwise top 4)</option>
            <option value="none">No finals</option>
            <option value="placings">Placing games only (1st v 2nd, 3rd v 4th ...)</option>
            <option value="series">A finals series</option>
          </select>
        </label>
        {style === "placings" && (
          <label className="text-xs font-bold text-slate-600">Places played for
            <select className={sel} value={places} onChange={(e) => setPlaces(Number(e.target.value))}>{PLACING_OPTIONS.map((n) => <option key={n} value={n}>top {n}</option>)}</select>
          </label>
        )}
        {style === "series" && (
          <label className="text-xs font-bold text-slate-600">Series
            <select className={sel} value={template} onChange={(e) => setTemplate(e.target.value)}>{SERIES_TEMPLATES.map((t) => <option key={t.id} value={t.id}>{t.label}</option>)}</select>
          </label>
        )}
      </div>
      {style === "series" && <p className="text-xs font-semibold text-slate-500">{SERIES_TEMPLATES.find((t) => t.id === template)?.blurb}</p>}
      <p className="text-sm font-bold text-slate-700">{describeSeasonFormat(teamCount, { legs, finals })}</p>
      {plan && plan.games.length > 0 && (
        <ol className="list-decimal space-y-0.5 pl-5 text-xs font-semibold text-slate-600">
          {plan.games.map((g) => <li key={g.game}>Week {g.week}: {g.name}</li>)}
        </ol>
      )}
      {problem && <p role="alert" className="text-xs font-bold text-red-700">{problem}</p>}
      <button type="button" disabled={!!problem} onClick={() => void save()} className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-black text-white disabled:opacity-40">Save</button>
      {msg && <p role="status" className="text-xs font-bold text-slate-600">{msg}</p>}
    </fieldset>
  );
}
