// The look of the match centre's tables and cards, shared by the player and official pages so they match it:
// glass panel on the dark page, small yellow capital heading, pale uppercase column heads, thin white dividers.
import type { ReactNode } from "react";

export const dpHead = "px-4 py-2 text-xs font-semibold uppercase tracking-wider text-white/50";
export const dpRow = "border-t border-white/10 transition-colors hover:bg-white/5";
export const dpLink = "font-bold text-white underline-offset-4 hover:underline focus-visible:underline";

export function DarkPanel({ title, children, className = "" }: { title: string; children: ReactNode; className?: string }) {
  return (
    <section className={`mt-8 ${className}`}>
      <h2 className="text-[10px] font-black uppercase tracking-[0.3em] text-yellow-200">{title}</h2>
      <div className="mt-3 overflow-hidden rounded-2xl border border-white/10 bg-black/20 text-white">{children}</div>
    </section>
  );
}

export function StatTiles({ items }: { items: [label: string, value: string | number][] }) {
  return (
    <dl className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-5">
      {items.map(([label, value]) => (
        <div key={label} className="rounded-2xl border border-white/10 bg-black/20 px-4 py-4 text-center text-white">
          <dt className="text-[10px] font-black uppercase tracking-widest text-white/60">{label}</dt>
          <dd className="mt-1 text-3xl font-black tabular-nums">{value}</dd>
        </div>
      ))}
    </dl>
  );
}
