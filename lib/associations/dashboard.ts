// lib/associations/dashboard.ts — what an association needs to look at, and its numbers this season and over all time. Pure.
import type { OrgMoneyView } from "@/lib/finance/orgMoneyServer";

export interface AssocFacts {
  associationId: string;
  /** Nomination windows closing in the next 14 days, soonest first. */
  closingWindows: { windowId: string; title: string; closeDate: string; daysLeft: number; pending: number }[];
  /** Windows already closed that still have nominations waiting for a decision. */
  waitingNominations: number;
  /** Result disputes waiting for a decision from this association, and how many days the oldest has waited. */
  disputes?: { waiting: number; oldestDays: number };
  /** Tournaments the association hosts that start in the next 90 days. */
  tournaments: { tournamentId: string; title: string; startDate: string; daysAway: number; location: string }[];
  meetings: { meetingId: string; title: string; at: string; daysAway: number; kind: string; status: string }[];
  events: { id: string; name: string; at: string; daysAway: number }[];
  /** Tournament fees still outstanding from clubs' teams and members, by club. */
  owedByClubs: { clubId: string; clubName: string; cents: number }[];
  /** Open affiliation fees and fines between this association, those below it and those above it. */
  invoices?: OrgMoneyView;
  stats: {
    season: string;
    clubs: number; teams: number;
    membersNow: number; membersAllTime: number;
    competitionsNow: number; competitionsAllTime: number;
    matchesPlayedNow: number; matchesPlayedAllTime: number;
    seasonsRun: number;
    /** Registrations this season so far and last season in full. */
    registrationsNow?: number; registrationsLastSeason?: number;
  };
}
export interface AssocAttention { key: string; level: "urgent" | "soon" | "info"; title: string; detail: string; href: string }

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
const money = (c: number) => `$${Math.round(c / 100).toLocaleString("en-AU")}`;
export const daysText = (n: number) => (n <= 0 ? "today" : n === 1 ? "tomorrow" : `in ${n} days`);

export function buildAssocAttention(f: AssocFacts): AssocAttention[] {
  const out: AssocAttention[] = [];
  const soon = f.closingWindows.filter((w) => w.daysLeft <= 3);
  if (soon.length) out.push({ key: "closing-soon", level: "urgent", title: `${plural(soon.length, "nomination window")} closing within 3 days`, detail: soon.slice(0, 3).map((w) => `${w.title} (${daysText(w.daysLeft)})`).join(", "), href: "/admin/nominations" });
  const later = f.closingWindows.filter((w) => w.daysLeft > 3);
  if (later.length) out.push({ key: "closing", level: "soon", title: `${plural(later.length, "nomination window")} closing in the next 2 weeks`, detail: later.slice(0, 3).map((w) => `${w.title} (${daysText(w.daysLeft)})`).join(", "), href: "/admin/nominations" });
  if (f.waitingNominations > 0) out.push({ key: "waiting", level: "soon", title: `${plural(f.waitingNominations, "nomination")} waiting for a decision`, detail: "From windows that have closed.", href: "/admin/nominations" });
  if (f.disputes && f.disputes.waiting > 0) out.push({ key: "disputes", level: f.disputes.oldestDays >= 5 ? "urgent" : "soon", title: `${plural(f.disputes.waiting, "result dispute")} waiting for a decision`, detail: `The oldest has waited ${plural(f.disputes.oldestDays, "day")}. Disputes must be raised within 7 days of the match.`, href: "/admin/result-disputes" });
  const inv = f.invoices;
  if (inv && inv.youOwe.totalCents > 0) out.push({ key: "you-owe", level: inv.youOwe.overdueCents > 0 ? "urgent" : "soon", title: `You owe ${money(inv.youOwe.totalCents)}${inv.youOwe.overdueCents > 0 ? ` (${money(inv.youOwe.overdueCents)} overdue)` : ""}`, detail: inv.youOwe.byOrg.slice(0, 3).map((o) => `${o.name} ${money(o.cents)}`).join(", "), href: "/admin/finance-summary" });
  if (inv && inv.owedToYou.totalCents > 0) out.push({ key: "owed-to-you", level: inv.owedToYou.overdueCents > 0 ? "soon" : "info", title: `${money(inv.owedToYou.totalCents)} owed to you by ${plural(inv.owedToYou.byOrg.length, "organisation")}${inv.owedToYou.overdueCents > 0 ? ` (${money(inv.owedToYou.overdueCents)} overdue)` : ""}`, detail: inv.owedToYou.byOrg.slice(0, 3).map((o) => `${o.name} ${money(o.cents)}`).join(", "), href: "/admin/finance-summary" });
  const owed = f.owedByClubs.reduce((s, c) => s + c.cents, 0);
  if (owed > 0) out.push({ key: "owed", level: "soon", title: `${money(owed)} tournament fees owed by ${plural(f.owedByClubs.length, "club")}`, detail: f.owedByClubs.slice(0, 3).map((c) => `${c.clubName} ${money(c.cents)}`).join(", "), href: "/admin/finance-summary" });
  const meeting = f.meetings.find((m) => m.daysAway <= 14);
  if (meeting) out.push({ key: "meeting", level: "info", title: `${meeting.title} ${daysText(meeting.daysAway)}`, detail: meeting.status === "draft" ? "Notice not sent yet." : "Notice sent.", href: "/admin/meetings" });
  const t = f.tournaments.find((x) => x.daysAway <= 30);
  if (t) out.push({ key: "tournament", level: "info", title: `${t.title} starts ${daysText(t.daysAway)}`, detail: t.location, href: "/admin/tournaments" });
  const order = { urgent: 0, soon: 1, info: 2 } as const;
  return out.sort((a, b) => order[a.level] - order[b.level]);
}
