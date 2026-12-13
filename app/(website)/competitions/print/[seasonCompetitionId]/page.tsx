// A clean paper version of a competition's draw and ladder: black on white, grouped by round and day, one click to print or save as PDF.
import Link from "next/link";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import PrintButton from "@/components/competitions/PrintButton";
import { getPublicLeagueById } from "@/lib/public/publicLeagues";
import { getMatches } from "@/lib/data/matches";
import { getLiveStandingsDivision } from "@/lib/data/liveStandings";
import { buildDrawSheet, byesFor, teamsIn, viewOf, type SheetMatch } from "@/lib/public/printSheet";

export const dynamic = "force-dynamic";
type Props = { params: Promise<{ seasonCompetitionId: string }>; searchParams: Promise<{ view?: string; round?: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const league = await getPublicLeagueById((await params).seasonCompetitionId);
  return { title: league ? `${league.competitionName ?? league.competitionId} ${league.season} – draw and ladder` : "Competition not found", robots: { index: false } };
}

export default async function PrintPage({ params, searchParams }: Props) {
  const { seasonCompetitionId } = await params;
  const sp = await searchParams;
  const league = await getPublicLeagueById(seasonCompetitionId);
  if (!league) notFound();
  const view = viewOf(sp.view);
  const round = sp.round?.trim() || null;

  const all = await getMatches({ owningAssociationId: league.owningAssociationId });
  const matches: SheetMatch[] = all.filter((m) => m.seasonCompetitionId === seasonCompetitionId).map((m) => ({
    round: m.round, roundLabel: m.roundLabel, dateTime: m.dateTime, venue: m.venue, home: m.homeTeam.name, away: m.awayTeam.name,
    status: m.status, homeScore: m.score?.home ?? null, awayScore: m.score?.away ?? null, disputed: m.disputed,
  }));
  const rounds = buildDrawSheet(matches, round);
  const teams = teamsIn(matches);
  const division = view === "draw" ? null : await getLiveStandingsDivision(seasonCompetitionId);
  const title = `${league.competitionName ?? league.competitionId} ${league.season}`;
  const link = (v: string, r?: string) => `/competitions/print/${encodeURIComponent(seasonCompetitionId)}?view=${v}${r ? `&round=${encodeURIComponent(r)}` : ""}`;

  return (
    <main className="mx-auto max-w-4xl bg-white px-4 py-6 text-slate-900 print:max-w-none print:p-0">
      <style>{`@media print { header, footer, nav { display: none !important; } body { background: #fff !important; } @page { size: A4; margin: 14mm; } .keep { break-inside: avoid; } }`}</style>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 print:hidden">
        <Link href={`/competitions/leagues/${encodeURIComponent(seasonCompetitionId)}`} className="text-sm font-bold text-slate-600 underline">← Back to the competition</Link>
        <div className="flex flex-wrap items-center gap-2 text-sm font-bold">
          {(["both", "draw", "ladder"] as const).map((v) => <Link key={v} href={link(v, round ?? undefined)} className={`rounded-lg border px-3 py-1.5 ${v === view ? "border-slate-900 bg-slate-900 text-white" : "border-slate-300"}`}>{v === "both" ? "Draw and ladder" : v === "draw" ? "Draw" : "Ladder"}</Link>)}
          <PrintButton />
        </div>
      </div>

      <h1 className="text-2xl font-black">{title}</h1>
      <p className="mb-5 text-xs text-slate-500">Printed {new Date().toLocaleDateString("en-AU", { day: "numeric", month: "long", year: "numeric", timeZone: "Australia/Brisbane" })}. Times are local. Check the website for late changes.</p>

      {view !== "draw" && division && (
        <section className="keep mb-8">
          <h2 className="mb-2 text-lg font-black">Ladder</h2>
          <table className="w-full border-collapse text-sm">
            <thead><tr className="border-b-2 border-slate-900 text-left text-xs uppercase"><th className="py-1 pr-2">#</th><th className="pr-2">Team</th><th className="px-1 text-right">P</th><th className="px-1 text-right">W</th><th className="px-1 text-right">D</th><th className="px-1 text-right">L</th><th className="px-1 text-right">GF</th><th className="px-1 text-right">GA</th><th className="px-1 text-right">GD</th><th className="px-1 text-right">Pts</th></tr></thead>
            <tbody>
              {division.teams.map((t, i) => (
                <tr key={t.teamId ?? t.club} className={`border-b border-slate-300 ${division.finalsPlaces && i + 1 === division.finalsPlaces ? "border-b-2 border-slate-900" : ""}`}>
                  <td className="py-1 pr-2 font-bold">{t.pos ?? i + 1}</td><td className="pr-2 font-semibold">{t.club}</td>
                  <td className="px-1 text-right">{t.played ?? t.p ?? 0}</td><td className="px-1 text-right">{t.won ?? t.w ?? 0}</td><td className="px-1 text-right">{t.drawn ?? t.d ?? 0}</td><td className="px-1 text-right">{t.lost ?? t.l ?? 0}</td>
                  <td className="px-1 text-right">{t.goalsFor ?? 0}</td><td className="px-1 text-right">{t.goalsAgainst ?? 0}</td><td className="px-1 text-right">{t.gd ?? t.goalDifference ?? 0}</td><td className="px-1 text-right font-black">{t.pts}</td>
                </tr>
              ))}
            </tbody>
          </table>
          {division.finalsPlaces ? <p className="mt-1 text-xs text-slate-500">The top {division.finalsPlaces} teams play finals (line under place {division.finalsPlaces}).</p> : null}
        </section>
      )}

      {view !== "ladder" && (
        <section>
          <h2 className="mb-2 text-lg font-black">Draw</h2>
          {rounds.length === 0 && <p className="text-sm text-slate-500">No published fixtures yet.</p>}
          <div className="print:hidden mb-3 text-xs font-bold text-slate-500">Show: <Link className="underline" href={link(view)}>all rounds</Link>{rounds.length > 1 || round ? <> · {rounds.map((r) => <Link key={r.key} className="mr-2 underline" href={link(view, r.key)}>{r.label}</Link>)}</> : null}</div>
          {rounds.map((r) => {
            const byes = byesFor(matches, r.key, teams);
            return (
              <div key={r.key} className="keep mb-6">
                <h3 className="border-b-2 border-slate-900 pb-1 text-base font-black">{r.label}</h3>
                {r.days.map((d) => (
                  <div key={d.day} className="mt-2">
                    <p className="text-xs font-black uppercase tracking-wide text-slate-500">{d.day}</p>
                    <table className="w-full border-collapse text-sm"><tbody>
                      {d.matches.map((m, i) => (
                        <tr key={i} className="border-b border-slate-200"><td className="w-16 py-1 font-bold">{m.time}</td><td className="font-semibold">{m.home} <span className="font-normal text-slate-500">v</span> {m.away}</td><td className="text-slate-600">{m.venue}</td><td className="w-28 text-right font-black">{m.result}</td></tr>
                      ))}
                    </tbody></table>
                  </div>
                ))}
                {byes.length > 0 && !/final/i.test(r.key) && <p className="mt-1 text-xs text-slate-500">Bye: {byes.join(", ")}</p>}
              </div>
            );
          })}
        </section>
      )}
    </main>
  );
}
