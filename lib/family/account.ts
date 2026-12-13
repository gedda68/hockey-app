// lib/family/account.ts — one view of a family: each person, where they play (main club, second clubs, loans, teams), what is
// owing, the next match, and what is waiting for the family to answer. Pure: the route loads the records.
import { activeRosterMemberIds } from "@/lib/officiating/umpireCoiAndAvailability";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface WaitingItem { kind: "approval" | "pool" | "transfer" | "fee"; text: string; link: string }
export interface PersonView {
  memberId: string; name: string; age: number | null; isMinor: boolean; isMe: boolean;
  mainClub: string | null; status: string | null;
  /** Clubs and associations they may also play for this season, kept apart from the main club so nobody is counted twice. */
  alsoPlaysFor: string[];
  teams: { teamId: string; name: string; clubName: string | null }[];
  owingCents: number; nextMatch: { start: string; teamName: string } | null; waiting: WaitingItem[];
}
export interface FamilyView { people: PersonView[]; owingCents: number; waitingCount: number }

export const ageOn = (dob: unknown, now: Date): number | null => {
  const d = new Date(String(dob ?? ""));
  if (Number.isNaN(d.getTime())) return null;
  let a = now.getFullYear() - d.getFullYear();
  const m = now.getMonth() - d.getMonth();
  if (m < 0 || (m === 0 && now.getDate() < d.getDate())) a--;
  return a;
};
const cents = (p: Doc) => (Number.isFinite(p.amountCents) ? Number(p.amountCents) : Math.round(Number(p.amount ?? 0) * 100));
const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const nameOf = (m: Doc) => `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`.trim() || String(m.memberId);

export interface Inputs {
  me: string; members: Doc[]; clubNames: Map<string, string>; teams: Doc[]; payments: Doc[]; fixtures: Doc[];
  /** Counts of guardian approvals waiting, by child. */ approvals: Map<string, number>;
  pool: Doc[]; transfers: Doc[]; now?: Date; seasonYear?: string;
}

export function buildFamilyAccount(i: Inputs): FamilyView {
  const now = i.now ?? new Date();
  const season = i.seasonYear ?? String(now.getFullYear());
  const people: PersonView[] = i.members.map((m) => {
    const id = String(m.memberId);
    const age = ageOn(m.personalInfo?.dateOfBirth, now);
    const clubId = String(m.membership?.clubId ?? m.clubId ?? "");
    const teams = i.teams.filter((t) => activeRosterMemberIds(t).has(id)).map((t) => ({ teamId: String(t.teamId), name: String(t.name ?? t.teamName ?? t.teamId), clubName: i.clubNames.get(String(t.clubId)) ?? null }));
    const also = [
      ...((m.secondaryClubs ?? []) as Doc[]).filter((s) => String(s.seasonYear) >= season).map((s) => `${s.clubName || i.clubNames.get(String(s.clubId)) || "Another club"}${s.division ? ` (${s.division})` : ""}`),
      ...((m.repLoans ?? []) as Doc[]).filter((l) => String(l.seasonYear) >= season).map((l) => `${l.associationName || "Another association"}: ${l.tournamentName ?? l.ageGroup}`),
    ];
    const owing = i.payments.filter((p) => String(p.memberId) === id && ["pending", "failed"].includes(String(p.status))).reduce((s, p) => s + cents(p), 0);
    const ids = new Set(teams.map((t) => t.teamId));
    const next = i.fixtures.filter((f) => (ids.has(String(f.homeTeamId)) || ids.has(String(f.awayTeamId))) && String(f.scheduledStart) >= now.toISOString()).sort((a, b) => String(a.scheduledStart).localeCompare(String(b.scheduledStart)))[0];
    const myTeam = next ? teams.find((t) => t.teamId === String(next.homeTeamId) || t.teamId === String(next.awayTeamId)) : undefined;
    const waiting: WaitingItem[] = [];
    const a = i.approvals.get(id) ?? 0;
    if (a) waiting.push({ kind: "approval", text: `${a} role${a > 1 ? "s" : ""} waiting for your approval`, link: "/admin/guardian-approvals" });
    for (const o of i.pool.filter((p) => String(p.memberId) === id && p.status === "awaiting_consent")) waiting.push({ kind: "pool", text: `Agree or decline playing ${o.ageGroup} for ${o.request?.associationName ?? "another association"} at ${o.request?.tournamentName ?? "a tournament"}${o.releaseFeeCents ? ` (release fee ${money(o.releaseFeeCents)})` : ""}`, link: "/admin/player-pool" });
    for (const t of i.transfers.filter((x) => String(x.memberId) === id && ["requested", "awaiting_release", "awaiting_clearance", "awaiting_payment"].includes(String(x.status)))) {
      const fee = t.status === "awaiting_payment";
      waiting.push({ kind: fee ? "fee" : "transfer", text: fee ? `Pay the ${money(t.releaseFeeCents ?? 0)} release fee so ${nameOf(m).split(" ")[0]} can play for ${t.toClubName ?? "the other club"}` : `${t.kind === "second_club" ? "Request to play for" : "Transfer to"} ${t.toClubName ?? "another club"} is in progress`, link: fee ? "/admin/my-fees" : "/admin/transfers" });
    }
    for (const o of i.pool.filter((p) => String(p.memberId) === id && p.status === "awaiting_payment")) waiting.push({ kind: "fee", text: `Pay the ${money(o.releaseFeeCents ?? 0)} release fee so ${nameOf(m).split(" ")[0]} can play for ${o.request?.associationName ?? "the other association"}`, link: "/admin/my-fees" });
    return { memberId: id, name: nameOf(m), age, isMinor: age !== null && age < 18, isMe: id === i.me, mainClub: i.clubNames.get(clubId) ?? null, status: m.membership?.status ?? null, alsoPlaysFor: also, teams, owingCents: owing, nextMatch: next ? { start: String(next.scheduledStart), teamName: myTeam?.name ?? "" } : null, waiting };
  });
  people.sort((a, b) => Number(b.isMe) - Number(a.isMe) || (b.age ?? 0) - (a.age ?? 0));
  return { people, owingCents: people.reduce((s, p) => s + p.owingCents, 0), waitingCount: people.reduce((s, p) => s + p.waiting.length, 0) };
}
