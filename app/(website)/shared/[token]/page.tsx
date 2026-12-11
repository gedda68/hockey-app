import type { Metadata } from "next";
import { getDatabase } from "@/lib/mongodb";
import { openShare } from "@/lib/insights/share";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Shared report", robots: { index: false, follow: false }, referrer: "no-referrer" };

const when = (s: string) => new Date(s).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Brisbane" });

export default async function SharedReportPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const r = await openShare(await getDatabase(), token);
  if (!r) {
    return (
      <div className="min-h-screen bg-slate-50 px-4 py-16 text-center">
        <h1 className="text-2xl font-black text-slate-800">This link has expired</h1>
        <p className="mt-2 text-slate-600">Ask the person who sent it for a new one.</p>
      </div>
    );
  }
  return (
    <div className="min-h-screen bg-slate-50 px-4 py-10 md:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <header>
          <p className="text-xs font-black uppercase tracking-widest text-slate-500">{r.organisation}</p>
          <h1 className="text-3xl font-black text-slate-900">{r.title}</h1>
          <p className="mt-1 text-sm text-slate-600">Saved {when(r.savedAt)}. View only. This link works until {when(r.expiresAt)}.</p>
        </header>
        {r.sheets.map((s) => (
          <section key={s.name} className="overflow-x-auto rounded-2xl border border-slate-200 bg-white p-4">
            <h2 className="mb-2 font-black text-slate-800">{s.name}</h2>
            <table className="w-full text-left text-sm">
              <thead>{s.rows.slice(0, 1).map((row, i) => <tr key={i} className="border-b-2 border-slate-200">{row.map((c, j) => <th key={j} scope="col" className="px-2 py-1 text-xs font-black uppercase text-slate-500">{String(c ?? "")}</th>)}</tr>)}</thead>
              <tbody>{s.rows.slice(1, 501).map((row, i) => <tr key={i} className="border-b border-slate-100">{row.map((c, j) => <td key={j} className="px-2 py-1 tabular-nums text-slate-800">{String(c ?? "")}</td>)}</tr>)}</tbody>
            </table>
          </section>
        ))}
      </div>
    </div>
  );
}
