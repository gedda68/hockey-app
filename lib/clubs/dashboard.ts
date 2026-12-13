// lib/clubs/dashboard.ts — what a club needs to look at today. Pure: facts in, a short ranked list out.
export interface ClubFacts {
  clubSlug: string;
  /** Matches in the next 7 days, one per team. */
  matches: { teamName: string; opponent: string; when: string; daysAway: number; level: "ok" | "tight" | "short" | "forfeit"; named: number; /** Players asked "can you play?" who have not answered. */ waiting?: number }[];
  rosteredNotFinancial: number;
  /** Data-quality and compliance health: 0 to 100, and the checks with something to fix. */
  health?: { score: number; issues: { id: string; title: string; severity: "high" | "medium" | "low"; count: number }[] } | null;
  planRequests: number;
  activeSquads: number;
  teams: number;
  /** Affiliation fees the club owes its association (open invoices). */
  owesAssociation?: { totalCents: number; overdueCents: number; count: number; names: string[] } | null;
  owingCents?: number | null;
  overdueCents?: number | null;
}
export interface Attention { key: string; level: "urgent" | "soon" | "info"; title: string; detail: string; href: string }

const money = (c: number) => `$${(c / 100).toLocaleString("en-AU", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`;
const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;

export function buildAttention(f: ClubFacts): Attention[] {
  const out: Attention[] = [];
  const outlook = `/admin/clubs/${f.clubSlug}/team-outlook`;
  const forfeit = f.matches.filter((m) => m.level === "forfeit");
  if (forfeit.length) out.push({ key: "forfeit", level: "urgent", title: `${plural(forfeit.length, "team")} can't field a side`, detail: forfeit.slice(0, 3).map((m) => `${m.teamName} (${m.when.toLowerCase()})`).join(", ") + ". Fewer than 7 available is a forfeit.", href: outlook });
  const short = f.matches.filter((m) => m.level === "short");
  if (short.length) out.push({ key: "short", level: "urgent", title: `${plural(short.length, "team")} short of 11`, detail: short.slice(0, 3).map((m) => `${m.teamName} (${m.when.toLowerCase()})`).join(", ") + ". They can play, but can't enter a full side.", href: outlook });
  const unnamed = f.matches.filter((m) => m.named === 0 && m.daysAway <= 3 && m.level !== "forfeit");
  if (unnamed.length) out.push({ key: "unnamed", level: "soon", title: `${plural(unnamed.length, "squad")} not named yet`, detail: unnamed.slice(0, 3).map((m) => `${m.teamName} v ${m.opponent} (${m.when.toLowerCase()})`).join(", "), href: `/admin/clubs/${f.clubSlug}/match-rosters` });
  const unanswered = f.matches.filter((m) => (m.waiting ?? 0) > 0 && m.daysAway <= 3 && m.level !== "forfeit");
  if (unanswered.length) {
    const total = unanswered.reduce((s, m) => s + (m.waiting ?? 0), 0);
    out.push({ key: "unanswered", level: "soon", title: `${plural(total, "player")} haven't said if they can play`, detail: unanswered.slice(0, 3).map((m) => `${m.teamName} (${m.waiting}, ${m.when.toLowerCase()})`).join(", "), href: outlook });
  }
  if (f.rosteredNotFinancial > 0) out.push({ key: "notFinancial", level: "soon", title: `${plural(f.rosteredNotFinancial, "rostered player")} not financial`, detail: "They can't be named for a match until their registration is paid.", href: "/admin/members" });
  const oa = f.owesAssociation;
  if (oa && oa.totalCents > 0) out.push({ key: "affiliation", level: oa.overdueCents > 0 ? "urgent" : "soon", title: `${money(oa.totalCents)} owing to ${oa.names.length === 1 ? oa.names[0] : "your association"}${oa.overdueCents > 0 ? ` (${money(oa.overdueCents)} overdue)` : ""}`, detail: oa.overdueCents > 0 ? "Late charges of 5% (then 10%) are added to affiliation fees." : `${plural(oa.count, "invoice")} open.`, href: "/admin/finance-summary" });
  if ((f.overdueCents ?? 0) > 0) out.push({ key: "overdue", level: "soon", title: `${money(f.overdueCents as number)} overdue`, detail: f.owingCents ? `${money(f.owingCents)} owing in total.` : "Fees past their due date.", href: "/admin/finance-summary" });
  if (f.planRequests > 0) out.push({ key: "plans", level: "soon", title: `${plural(f.planRequests, "payment plan request")}`, detail: "Waiting for the treasurer to approve or decline.", href: "/admin/finance-summary" });
  for (const i of (f.health?.issues ?? []).filter((x) => x.count > 0 && x.severity !== "low").slice(0, 3)) {
    out.push({ key: `health:${i.id}`, level: i.severity === "high" ? "soon" : "info", title: `${i.title}: ${i.count}`, detail: "From the club health check.", href: "/admin/club-health" });
  }
  const order = { urgent: 0, soon: 1, info: 2 } as const;
  return out.sort((a, b) => order[a.level] - order[b.level]);
}

export const allClear = (f: ClubFacts): string =>
  f.teams === 0 ? "No teams set up yet." : f.matches.length === 0 ? "Nothing on in the next 7 days." : "All teams look ready for the week.";
