// Shown for a menu item or link whose page hasn't been built yet, so nobody lands on a dead end.

import Link from "next/link";

export const titleFromSlug = (slug: string[]): string => {
  const last = [...slug].reverse().find((s) => !/^\[|^\d+$/.test(s)) ?? "This page";
  const t = decodeURIComponent(last).replace(/[-_]+/g, " ").trim();
  return t.charAt(0).toUpperCase() + t.slice(1);
};

export default function ComingSoon({ title, backHref, backLabel, dark = false }: { title: string; backHref: string; backLabel: string; dark?: boolean }) {
  return (
    <section className={`rounded-3xl px-6 py-16 text-center ${dark ? "bg-white/10 text-white" : "bg-white text-slate-800 shadow-sm ring-1 ring-slate-100"}`}>
      <p className="text-[10px] font-black uppercase tracking-[0.3em] text-yellow-500">Still to be done</p>
      <h1 className={`mt-2 text-3xl font-black ${dark ? "text-white" : "text-[var(--brand-ink,#06054e)]"}`}>{title}</h1>
      <p className={`mx-auto mt-3 max-w-md text-sm font-semibold ${dark ? "text-white/80" : "text-slate-500"}`}>
        This page hasn’t been built yet. The link is in place, so it will work as soon as the page is ready.
      </p>
      <Link href={backHref} className="mt-6 inline-block rounded-full bg-yellow-400 px-6 py-2.5 text-xs font-black uppercase text-[var(--brand-ink,#06054e)] hover:bg-yellow-300">{backLabel}</Link>
    </section>
  );
}
