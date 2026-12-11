// lib/insights/groups.ts — the reports grouped the way people look for them: money, people, competition, officials,
// safety and privacy, and communications. The menu and the Insights page both read this, so they always agree.
export interface InsightGroup { key: string; label: string; icon: string; description: string; kinds: readonly string[] }

export const INSIGHT_GROUPS: readonly InsightGroup[] = [
  { key: "money", label: "Money & sales", icon: "💰", description: "Sales, money by purpose, cash, targets and online checkouts", kinds: ["sales", "money", "cash", "targets", "forecast", "assocmoney", "fines", "checkouts", "reminders"] },
  { key: "people", label: "Members & participation", icon: "👥", description: "Member counts, leaving, families, catchment, squads, volunteers and who plays most", kinds: ["counts", "leaving", "families", "catchment", "engagement", "squads", "playerload", "mostgames", "volunteers"] },
  { key: "competition", label: "Competition & matches", icon: "🏑", description: "Competition health, league table, match statistics, trends and selection fairness", kinds: ["competition", "league", "matchstats", "trends", "fairness"] },
  { key: "officials", label: "Officials", icon: "🧑‍⚖️", description: "Umpires and technical officials", kinds: ["officials", "officiating"] },
  { key: "safety", label: "Safety & privacy", icon: "🛡️", description: "Injuries and incidents, privacy deadlines", kinds: ["safety", "privacyclock"] },
  { key: "comms", label: "Website & messages", icon: "📣", description: "Channels, site statistics, notification reach and public figures", kinds: ["channels", "sitestats", "reach", "public"] },
  { key: "saved", label: "Saved reports", icon: "🗄️", description: "Reports saved for the AGM and committee", kinds: ["archive"] },
];

/** The groups that have at least one of the given reports, each holding only those reports, in the group's order. */
export function groupTabs(available: readonly string[]): { key: string; label: string; icon: string; kinds: string[] }[] {
  const have = new Set(available);
  const out = INSIGHT_GROUPS.map((g) => ({ key: g.key, label: g.label, icon: g.icon, kinds: g.kinds.filter((k) => have.has(k)) })).filter((g) => g.kinds.length);
  // A report not in any group is never lost: it goes in a final "More reports" group.
  const placed = new Set(out.flatMap((g) => g.kinds));
  const rest = available.filter((k) => !placed.has(k));
  if (rest.length) out.push({ key: "more", label: "More reports", icon: "📁", kinds: rest });
  return out;
}

export const groupOfKind = (kind: string): string | null => INSIGHT_GROUPS.find((g) => g.kinds.includes(kind))?.key ?? null;
export const isGroupKey = (k: string | null | undefined): boolean => !!k && INSIGHT_GROUPS.some((g) => g.key === k);

/** Menu entries for the groups, each opening the Insights page on that group. */
export function insightMenuItems(): { label: string; href: string; icon: string; description: string }[] {
  return INSIGHT_GROUPS.map((g) => ({ label: g.label, href: `/admin/insights?group=${g.key}`, icon: g.icon, description: g.description }));
}
