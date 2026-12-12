"use client";

// A small preview of how an association's or club's colours will look on its site, with a warning when a
// colour is too light to read comfortably (and what the site will do about it).

import { portalPalette, type BrandInput } from "@/lib/brand/portalPalette";
import { themeWarnings } from "@/lib/brand/themeCheck";

export default function ThemePreview({ colours, name }: { colours: BrandInput; name: string }) {
  const pal = portalPalette(colours);
  const warnings = themeWarnings(colours);
  return (
    <div className="space-y-3" aria-label="Theme preview">
      <p className="text-xs font-black uppercase tracking-wide text-slate-400">How it will look</p>
      <div className="overflow-hidden rounded-2xl border-2 border-slate-100 bg-white">
        <div className="flex items-center justify-between px-5 py-4" style={{ background: `linear-gradient(90deg, ${pal["--brand-frame"]}, ${pal["--brand-secondary"]})`, color: pal["--brand-on-primary"] }}>
          <span className="font-black">{name || "Your name"}</span>
          <span className="text-xs font-bold opacity-80">News · Fixtures · Contact</span>
        </div>
        <div className="space-y-3 p-5">
          <h3 className="text-lg font-black" style={{ color: pal["--brand-ink"] }}>A heading on a white page</h3>
          <p className="text-sm font-semibold text-slate-600">Body text sits on white. <span className="font-black underline" style={{ color: pal["--brand-ink"] }}>A link</span> uses your colour, darkened if it needs to be.</p>
          <span className="inline-block rounded-xl px-4 py-2 text-xs font-black uppercase" style={{ background: pal["--brand-accent"], color: pal["--brand-on-accent"] }}>Register now</span>
        </div>
      </div>
      {warnings.length > 0 && (
        <ul className="space-y-2" role="status">
          {warnings.map((w, i) => (
            <li key={i} className={`rounded-xl border-2 px-4 py-3 text-sm font-semibold ${w.level === "warn" ? "border-amber-200 bg-amber-50 text-amber-900" : "border-slate-200 bg-slate-50 text-slate-700"}`}>
              <span className="font-black capitalize">{w.colour}:</span> {w.message}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
