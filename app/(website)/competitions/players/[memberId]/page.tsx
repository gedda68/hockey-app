import FollowButton from "@/components/follow/FollowButton";
import Link from "next/link";
import { notFound } from "next/navigation";
import { getPublicPlayerProfile } from "@/lib/data/publicPlayer";

import { PlayerViewBeacon } from "@/components/website/SiteTracker";
import BackLink from "@/components/ui/BackLink";
import { DarkPanel, StatTiles, dpHead, dpLink, dpRow } from "@/components/website/DarkPanel";
export const dynamic = "force-dynamic";

export default async function PublicPlayerPage({ params }: { params: Promise<{ memberId: string }> }) {
  const { memberId } = await params;
  const p = await getPublicPlayerProfile(decodeURIComponent(memberId));
  if (!p) notFound();

  const initials = p.name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  const accent = p.club ?? { primary: "#06054e", secondary: "#1a1870" };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[var(--brand-frame,#06054e)] via-slate-900 to-slate-800 px-4 py-10 md:px-8">
      <div className="mx-auto max-w-5xl">
        <PlayerViewBeacon memberId={decodeURIComponent(memberId)} name={p.name} division={p.seasons[0]?.competitionName} />
        <BackLink tone="onDark" href="/competitions/standings">Back to standings</BackLink>

        {/* Profile header */}
        <section className="mt-6 overflow-hidden rounded-3xl bg-white shadow-2xl">
          <div
            className="flex flex-col gap-6 px-6 py-8 text-white sm:flex-row sm:items-center md:px-10"
            style={{ background: `linear-gradient(120deg, ${accent.primary}, ${accent.secondary})` }}
          >
            <div className="relative shrink-0">
              {p.photoUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={p.photoUrl} alt="" className="h-28 w-28 rounded-full object-cover ring-4 ring-white/40" />
              ) : (
                <span className="flex h-28 w-28 items-center justify-center rounded-full bg-white/20 text-4xl font-black ring-4 ring-white/40">
                  {initials}
                </span>
              )}
              {p.usualShirtNumber != null && (
                <span className="absolute -bottom-1 -right-1 flex h-10 min-w-10 items-center justify-center rounded-full bg-yellow-300 px-2 text-lg font-black text-slate-900 ring-4 ring-white">
                  {p.usualShirtNumber}
                </span>
              )}
            </div>
            <div className="min-w-0">
              <h1 className="text-3xl font-black md:text-4xl">{p.name}</h1>
              <div className="mt-2"><FollowButton kind="person" targetId={decodeURIComponent(memberId)} label="player" /></div>
              <p className="mt-2 flex items-center gap-2 text-lg font-semibold text-white/90">
                {p.club?.logo && (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={p.club.logo} alt="" className="h-7 w-7 rounded-full bg-white object-contain p-0.5" />
                )}
                {p.club?.name ?? "Club not recorded"}
                {p.isGoalkeeper && <span className="rounded-full bg-white/20 px-3 py-0.5 text-sm">Goalkeeper</span>}
              </p>
            </div>
          </div>

        </section>

        <StatTiles items={[["Games", p.career.appearances], ["Goals", p.career.goals], ["Green cards", p.career.greenCards], ["Yellow cards", p.career.yellowCards], ["Red cards", p.career.redCards]]} />

        {/* Seasons */}
        <DarkPanel title="Competitions">
          {p.seasons.length === 0 ? (
            <p className="px-4 py-8 text-center text-sm text-white/60">No games recorded yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[560px] text-base">
                <thead>
                  <tr>
                    <th scope="col" className={`${dpHead} text-left`}>Season</th>
                    <th scope="col" className={`${dpHead} text-left`}>Competition</th>
                    <th scope="col" className={`${dpHead} text-left`}>Team</th>
                    <th scope="col" className={`${dpHead} w-16 text-center`}>Games</th>
                    <th scope="col" className={`${dpHead} w-16 text-center`}>Goals</th>
                    <th scope="col" className={`${dpHead} w-24 text-center`}>Cards</th>
                  </tr>
                </thead>
                <tbody>
                  {p.seasons.map((s) => (
                    <tr key={s.seasonCompetitionId} className={dpRow}>
                      <td className="px-4 py-2 font-semibold tabular-nums">{s.season}</td>
                      <td className="px-4 py-2">
                        <Link href={`/competitions/standings?seasonCompetitionId=${encodeURIComponent(s.seasonCompetitionId)}`} className={dpLink}>
                          {s.competitionName}
                        </Link>
                      </td>
                      <td className="px-4 py-2 text-white/70">{s.teamName ?? "—"}</td>
                      <td className="px-4 py-2 text-center tabular-nums">{s.appearances}</td>
                      <td className="px-4 py-2 text-center font-black tabular-nums">{s.totals?.goals ?? 0}</td>
                      <td className="px-4 py-2">
                        <CardTally green={s.totals?.greenCards ?? 0} yellow={s.totals?.yellowCards ?? 0} red={s.totals?.redCards ?? 0} />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </DarkPanel>

        {/* Recent matches */}
        {p.recentMatches.length > 0 && (
          <DarkPanel title="Recent matches">
            <ul>
              {p.recentMatches.map((m, idx) => {
                const res =
                  m.teamScore == null || m.opponentScore == null ? null : m.teamScore > m.opponentScore ? "W" : m.teamScore < m.opponentScore ? "L" : "D";
                return (
                  <li key={m.fixtureId} className={idx ? dpRow : ""}>
                    <Link
                      href={`/competitions/matches/${encodeURIComponent(m.fixtureId)}`}
                      className="flex flex-wrap items-center gap-4 px-4 py-3 focus-visible:bg-white/10 focus-visible:outline-none"
                    >
                      <span
                        className={`flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-sm font-black text-white ${
                          res === "W" ? "bg-emerald-500" : res === "L" ? "bg-rose-500" : res === "D" ? "bg-slate-500" : "bg-white/20"
                        }`}
                      >
                        {res ?? "–"}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-bold">
                          {m.isHome ? "vs" : "@"} {m.opponentName}
                        </span>
                        <span className="block text-sm text-white/60">
                          {m.competitionName}
                          {m.round != null ? ` · Round ${m.round}` : ""}
                          {m.dateTime
                            ? ` · ${new Date(m.dateTime).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Brisbane" })}`
                            : ""}
                        </span>
                      </span>
                      <span className="text-xl font-black tabular-nums">
                        {m.teamScore ?? "-"}:{m.opponentScore ?? "-"}
                      </span>
                      <span className="flex w-28 items-center justify-end gap-2 text-sm font-semibold text-white/70">
                        {m.goals > 0 && <span>● {m.goals}</span>}
                        {m.cards.map((c, i) => (
                          <span
                            key={i}
                            className={`inline-block h-4 w-3 rounded-[3px] ${c === "red_card" ? "bg-red-500" : c === "yellow_card" ? "bg-yellow-400" : "bg-emerald-500"}`}
                            aria-label={c.replace("_", " ")}
                          />
                        ))}
                        {m.shirtNumber != null && <span className="text-white/50">#{m.shirtNumber}</span>}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </DarkPanel>
        )}
      </div>
    </div>
  );
}

function CardTally({ green, yellow, red }: { green: number; yellow: number; red: number }) {
  if (!green && !yellow && !red) return <span className="block text-center text-white/40">—</span>;
  return (
    <span className="flex items-center justify-center gap-2 text-sm font-semibold tabular-nums">
      {green > 0 && <span className="flex items-center gap-1"><i className="inline-block h-4 w-3 rounded-[3px] bg-emerald-500" aria-label="green cards" />{green}</span>}
      {yellow > 0 && <span className="flex items-center gap-1"><i className="inline-block h-4 w-3 rounded-[3px] bg-yellow-400" aria-label="yellow cards" />{yellow}</span>}
      {red > 0 && <span className="flex items-center gap-1"><i className="inline-block h-4 w-3 rounded-[3px] bg-red-500" aria-label="red cards" />{red}</span>}
    </span>
  );
}
