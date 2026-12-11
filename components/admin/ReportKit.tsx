"use client";

// components/admin/ReportKit.tsx — the standard look of a report: the heading card with the organisation and period,
// summary tiles, cards and tables, notes underneath and the same download buttons (spreadsheet, print or save as PDF).
// The Insights reports follow this look; the older report pages use these pieces so every report feels the same.

import type { ReactNode } from "react";
import { Download, Printer } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";

export const reportCard = "rounded-2xl border-2 border-slate-100 bg-white p-5";

/** Heading card: "Reports" label, the title, then who it is about and the period; downloads sit on the right. */
export function ReportHeader({ title, organisation, period, subtitle, children }: { title: string; organisation?: string; period?: string; subtitle?: ReactNode; children?: ReactNode }) {
  const line = [organisation, period].filter(Boolean).join(": ");
  return (
    <>
      <div className="print:hidden"><PageHeader eyebrow="Reports" title={title} subtitle={subtitle ?? line} aside={children} detail={subtitle && line ? line : undefined} /></div>
      <div className="hidden print:block"><h1 className="text-xl font-black">{[organisation, title, period].filter(Boolean).join(", ")}</h1></div>
    </>
  );
}

const btn = "inline-flex items-center gap-1.5 rounded-xl bg-white/95 px-4 py-2 text-sm font-black text-[var(--brand-ink,#06054e)] hover:bg-white";

export function DownloadLink({ href, children }: { href: string; children: ReactNode }) {
  return <a href={href} className={btn}><Download size={14} /> {children}</a>;
}
export function PrintButton() {
  return <button type="button" className={btn} onClick={() => window.print()}><Printer size={14} /> Print or save as PDF</button>;
}

export function ReportTile({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: "bad" | "good" | "warn" }) {
  const colour = tone === "bad" ? "text-red-700" : tone === "good" ? "text-emerald-700" : tone === "warn" ? "text-amber-700" : "text-slate-900";
  return (
    <div className={`${reportCard} !p-4`}>
      <div className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-black ${colour}`}>{value}</div>
      {note && <div className="mt-0.5 text-xs font-semibold text-slate-500">{note}</div>}
    </div>
  );
}

export function ReportTiles({ children, cols = 4 }: { children: ReactNode; cols?: 3 | 4 | 5 }) {
  return <div className={`grid grid-cols-2 gap-3 ${cols === 5 ? "md:grid-cols-5" : cols === 3 ? "md:grid-cols-3" : "md:grid-cols-4"}`}>{children}</div>;
}

export function ReportSection({ title, children }: { title: string; children: ReactNode }) {
  return <section className={reportCard}><h2 className="mb-2 font-black text-slate-800">{title}</h2>{children}</section>;
}

export function ReportNotes({ children }: { children: ReactNode }) {
  return <p className="text-xs font-semibold text-slate-500">{children}</p>;
}
