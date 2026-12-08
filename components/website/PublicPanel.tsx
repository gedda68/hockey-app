// A white panel with a coloured heading band: the standard shell for the public Representative and Officials pages.

export default function PublicPanel({ kicker, title, intro, children }: { kicker?: string; title: string; intro?: string; children: React.ReactNode }) {
  return (
    <section className="overflow-hidden rounded-3xl bg-white shadow-sm ring-1 ring-slate-100">
      <header className="px-6 pb-5 pt-6 text-white" style={{ background: "linear-gradient(135deg, var(--banner-from, #06054e) 0%, var(--banner-to, #090836) 100%)" }}>
        {kicker && <p className="text-xs font-black uppercase tracking-widest text-white/70">{kicker}</p>}
        <h1 className="text-3xl font-black">{title}</h1>
        {intro && <p className="mt-1 max-w-2xl text-sm font-semibold text-white/80">{intro}</p>}
      </header>
      <div className="space-y-6 p-6">{children}</div>
    </section>
  );
}
