// Pool / division ladders for a representative tournament.
import type { Ladder } from "@/lib/tournaments/ladders";

export default function RepLadders({ ladders }: { ladders?: Ladder[] | null }) {
  if (!ladders?.length) return null;
  return (
    <section className="space-y-4" aria-label="Ladders">
      <h2 className="text-xs font-black uppercase tracking-widest text-slate-400">Ladders</h2>
      <div className="grid gap-4 lg:grid-cols-2">
        {ladders.map((l) => (
          <div key={l.key} className="overflow-x-auto rounded-2xl border-2 border-slate-100 bg-white">
            <p className="border-b border-slate-100 px-4 py-2 text-sm font-black text-[var(--brand-ink,#06054e)]">{l.label}</p>
            <table className="w-full text-xs">
              <thead className="text-[10px] font-black uppercase text-slate-400"><tr><th className="px-3 py-2 text-left">#</th><th className="px-2 text-left">Team</th>{["P", "W", "D", "L", "GF", "GA", "GD", "Pts"].map((h) => <th key={h} className="px-2 text-right">{h}</th>)}</tr></thead>
              <tbody>
                {l.rows.map((r) => (
                  <tr key={r.entryId} className="border-t border-slate-50 font-semibold text-slate-700">
                    <td className="px-3 py-1.5">{r.pos}</td><td className="px-2">{r.teamName}</td>
                    {[r.p, r.w, r.d, r.l, r.gf, r.ga, r.gd].map((v, i) => <td key={i} className="px-2 text-right">{v}</td>)}
                    <td className="px-2 text-right font-black">{r.pts}{r.adjustment ? <span title="Includes a points adjustment decided by the tournament panel" className="ml-1 text-[10px] text-red-600">({r.adjustment > 0 ? "+" : ""}{r.adjustment})</span> : null}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
      </div>
    </section>
  );
}
