// The part of a person's public bio shared by their page and the pop-up on the selected-teams page:
// every team at every level by year, then statistics for this year and all time (club and representative events).
import { DarkPanel, dpHead, dpRow } from "@/components/website/DarkPanel";
import type { PersonPageData } from "@/lib/people/personPage";

/** The player's photo when they (or a parent or guardian) have allowed it; otherwise their initials. */
export function Avatar({ name, photo, className = "h-20 w-20 text-2xl" }: { name: string; photo?: string; className?: string }) {
  const initials = name.split(/\s+/).filter(Boolean).map((w) => w[0]).slice(0, 2).join("").toUpperCase();
  return (
    <span className={`flex shrink-0 items-center justify-center overflow-hidden rounded-full bg-white/15 font-black text-white ${className}`} aria-hidden={photo ? undefined : true}>
      {photo
        // eslint-disable-next-line @next/next/no-img-element -- member-supplied image (data URL or hosted)
        ? <img src={photo} alt={name} className="h-full w-full object-cover" />
        : initials}
    </span>
  );
}

type Stats = NonNullable<PersonPageData["stats"]>;

function StatsPanel({ stats }: { stats: Stats }) {
  const rows: Array<[string, (l: Stats["allTime"]) => number]> = [
    ["Games", (l) => l.matches], ["Goals", (l) => l.goals], ["Assists", (l) => l.assists], ["Goalkeeper saves", (l) => l.gkSaves],
    ["Green cards", (l) => l.green], ["Yellow cards", (l) => l.yellow], ["Red cards", (l) => l.red],
  ];
  return (
    <>
      <DarkPanel title="Statistics">
        <table className="w-full text-base">
          <thead><tr><th scope="col" className={`${dpHead} text-left`}>Statistic</th><th scope="col" className={`${dpHead} text-center`}>{stats.year}</th><th scope="col" className={`${dpHead} text-center`}>All time</th></tr></thead>
          <tbody>
            {rows.map(([label, get]) => (
              <tr key={label} className={dpRow}><td className="px-4 py-2 font-semibold">{label}</td><td className="px-4 py-2 text-center font-black tabular-nums">{get(stats.thisYear)}</td><td className="px-4 py-2 text-center font-black tabular-nums">{get(stats.allTime)}</td></tr>
            ))}
          </tbody>
        </table>
      </DarkPanel>
      <DarkPanel title="By competition">
        <div className="overflow-x-auto">
          <table className="w-full min-w-[420px] text-base">
            <thead><tr><th scope="col" className={`${dpHead} text-left`}>Year</th><th scope="col" className={`${dpHead} text-left`}>Competition</th><th scope="col" className={`${dpHead} text-center`}>Games</th><th scope="col" className={`${dpHead} text-center`}>Goals</th></tr></thead>
            <tbody>
              {stats.club.matches > 0 || stats.club.goals > 0 ? <tr className={dpRow}><td className="px-4 py-2 tabular-nums">All</td><td className="px-4 py-2 font-bold">Club and association competitions</td><td className="px-4 py-2 text-center font-black tabular-nums">{stats.club.matches}</td><td className="px-4 py-2 text-center font-black tabular-nums">{stats.club.goals}</td></tr> : null}
              {stats.events.map((e) => (
                <tr key={e.tournamentId} className={dpRow}>
                  <td className="px-4 py-2 font-semibold tabular-nums">{e.season}</td>
                  <td className="px-4 py-2"><span className="font-bold">{e.title}</span><span className="block text-xs text-white/50">{[e.level, e.ageGroup, e.team].filter(Boolean).join(" · ")}</span></td>
                  <td className="px-4 py-2 text-center font-black tabular-nums">{e.line.matches}</td><td className="px-4 py-2 text-center font-black tabular-nums">{e.line.goals}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </DarkPanel>
    </>
  );
}

export default function BioSummary({ data }: { data: PersonPageData }) {
  return (
    <>
      {data.stats && <StatsPanel stats={data.stats} />}
      {data.teams.length > 0 && (
        <DarkPanel title="Teams played for">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[420px] text-base">
              <thead><tr><th scope="col" className={`${dpHead} text-left`}>Year</th><th scope="col" className={`${dpHead} text-left`}>Level</th><th scope="col" className={`${dpHead} text-left`}>Team</th><th scope="col" className={`${dpHead} text-left`}>Role</th></tr></thead>
              <tbody>
                {data.teams.map((t, i) => (
                  <tr key={`${t.season}|${t.level}|${t.team}|${t.competition}|${t.role}|${i}`} className={dpRow}>
                    <td className="px-4 py-2 font-semibold tabular-nums">{t.season}</td>
                    <td className="px-4 py-2 font-bold">{t.level}</td>
                    <td className="px-4 py-2">{t.team || "—"}<span className="block text-xs text-white/50">{t.competition}{t.matches ? ` · ${t.matches} ${t.matches === 1 ? "match" : "matches"}` : ""}</span></td>
                    <td className="px-4 py-2 text-white/70">{t.role}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </DarkPanel>
      )}
    </>
  );
}
