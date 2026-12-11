// A row of season totals a club or association has chosen to show. Counts only.
import type { Figure } from "@/lib/insights/publicFigures";

export default function PublicFiguresStrip({ figures, tone = "dark" }: { figures: Figure[]; tone?: "dark" | "light" }) {
  if (!figures.length) return null;
  const dark = tone === "dark";
  return (
    <section aria-label="This season in numbers" className={`rounded-3xl border p-4 ${dark ? "border-white/20 bg-white/10 text-white" : "border-slate-200 bg-white text-slate-800"}`}>
      <dl className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        {figures.map((f) => (
          <div key={f.key} className={`rounded-2xl px-4 py-3 ${dark ? "bg-white/10" : "bg-slate-50"}`}>
            <dd className="text-3xl font-black tabular-nums">{f.value.toLocaleString("en-AU")}</dd>
            <dt className={`text-[11px] font-black uppercase tracking-wider ${dark ? "text-white/70" : "text-slate-500"}`}>{f.label}</dt>
          </div>
        ))}
      </dl>
    </section>
  );
}
