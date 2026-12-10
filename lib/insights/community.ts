// lib/insights/community.ts
// Four community reports, all counts only (no names): family groups, where members live, safety and injury trends,
// and how engaged people are. Pure functions: the loaders in server.ts fetch the documents.

import { ageGroup } from "@/lib/reports/groups";

const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : 0);
const day = (s: unknown) => String(s ?? "").slice(0, 10);
const JUNIOR = new Set(["Under 6", "Under 8", "Under 10", "Under 12", "Under 14", "Under 16", "Under 18"]);

// ── Family groups ──────────────────────────────────────────────────────────────

export interface FamilyPerson { memberId: string; familyId?: string; links: string[]; dob?: string; gender?: string; player: boolean }
export interface FamilyReport {
  registered: number; players: number; familyGroups: number; peopleInFamilies: number; peopleInFamiliesPct: number;
  sizes: { size: string; families: number }[];
  multiPlayerFamilies: number; threePlusPlayerFamilies: number; mostPlayersInOneFamily: number;
  juniorPlayers: number; juniorsWithoutFamilyLink: number; juniorsWithoutFamilyLinkPct: number;
  linkedNotRegistered: number;
  notes: string[];
}

/** People are in the same group when they share a family id or are linked on either person's record. */
export function familyReport(people: FamilyPerson[], seasonYear: number): FamilyReport {
  const reg = new Map(people.map((p) => [p.memberId, p]));
  const parent = new Map<string, string>();
  const find = (x: string): string => { let r = x; while ((parent.get(r) ?? r) !== r) r = parent.get(r)!; parent.set(x, r); return r; };
  const union = (a: string, b: string) => { const ra = find(a), rb = find(b); if (ra !== rb) parent.set(ra, rb); };
  const byFam = new Map<string, string>();
  const outside = new Set<string>();
  const linked = new Set<string>();
  for (const p of people) {
    find(p.memberId);
    if (p.familyId) { const first = byFam.get(p.familyId); if (first) union(p.memberId, first); else byFam.set(p.familyId, p.memberId); linked.add(p.memberId); }
    for (const l of p.links) { if (!l || l === p.memberId) continue; linked.add(p.memberId); if (reg.has(l)) { union(p.memberId, l); linked.add(l); } else outside.add(l); }
  }
  const groups = new Map<string, FamilyPerson[]>();
  for (const p of people) { const r = find(p.memberId); (groups.get(r) ?? groups.set(r, []).get(r)!).push(p); }
  const fams = [...groups.values()].filter((g) => g.length >= 2);
  const dist = new Map<string, number>();
  for (const g of fams) { const k = g.length >= 5 ? "5 or more" : String(g.length); dist.set(k, (dist.get(k) ?? 0) + 1); }
  const playersIn = fams.map((g) => g.filter((p) => p.player).length);
  const juniors = people.filter((p) => p.player && JUNIOR.has(ageGroup(p.dob, seasonYear)));
  const noLink = juniors.filter((p) => !linked.has(p.memberId));
  const inFam = fams.reduce((s, g) => s + g.length, 0);
  return {
    registered: people.length, players: people.filter((p) => p.player).length, familyGroups: fams.length, peopleInFamilies: inFam, peopleInFamiliesPct: pct(inFam, people.length),
    sizes: ["2", "3", "4", "5 or more"].map((size) => ({ size, families: dist.get(size) ?? 0 })),
    multiPlayerFamilies: playersIn.filter((n) => n >= 2).length, threePlusPlayerFamilies: playersIn.filter((n) => n >= 3).length, mostPlayersInOneFamily: Math.max(0, ...playersIn),
    juniorPlayers: juniors.length, juniorsWithoutFamilyLink: noLink.length, juniorsWithoutFamilyLinkPct: pct(noLink.length, juniors.length),
    linkedNotRegistered: outside.size,
    notes: [
      "A family group is people who share a family record or are linked as relatives, counted among those registered this season.",
      "Juniors with no family link have no parent or guardian on record, which matters for consent, contact and safety.",
      "'Linked but not registered' are relatives of registered people who have no registration this season: the easiest people to invite back.",
    ],
  };
}

// ── Where members live ─────────────────────────────────────────────────────────

export interface AddressPerson { memberId: string; postcode?: string; suburb?: string; state?: string; dob?: string; player: boolean }
export interface CatchmentRow { postcode: string; suburb: string; state: string; members: number; players: number; juniors: number; sharePct: number; previous: number | null; changePct: number | null }
export interface CatchmentReport { total: number; withAddress: number; noAddress: number; areas: number; rows: CatchmentRow[]; smallAreas: { areas: number; members: number }; byState: { state: string; members: number }[]; notes: string[] }
export const MIN_AREA = 3;

export function catchmentReport(now: AddressPerson[], before: AddressPerson[], seasonYear: number): CatchmentReport {
  const key = (p: AddressPerson) => (String(p.postcode ?? "").trim().replace(/\s+/g, "") || "");
  const prevBy = new Map<string, number>();
  for (const p of before) if (key(p)) prevBy.set(key(p), (prevBy.get(key(p)) ?? 0) + 1);
  const by = new Map<string, { people: AddressPerson[]; suburbs: Map<string, number> }>();
  for (const p of now) { const k = key(p); if (!k) continue; const e = by.get(k) ?? by.set(k, { people: [], suburbs: new Map() }).get(k)!; e.people.push(p); const s = String(p.suburb ?? "").trim(); if (s) e.suburbs.set(s, (e.suburbs.get(s) ?? 0) + 1); }
  const withAddress = [...by.values()].reduce((s, e) => s + e.people.length, 0);
  const rows: CatchmentRow[] = []; let smallAreas = 0, smallMembers = 0;
  for (const [postcode, e] of by) {
    if (e.people.length < MIN_AREA) { smallAreas++; smallMembers += e.people.length; continue; }
    const suburb = [...e.suburbs].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "";
    const stateCount = new Map<string, number>(); for (const p of e.people) if (p.state) stateCount.set(p.state, (stateCount.get(p.state) ?? 0) + 1);
    const prev = before.length ? prevBy.get(postcode) ?? 0 : null;
    rows.push({ postcode, suburb, state: [...stateCount].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "", members: e.people.length, players: e.people.filter((p) => p.player).length, juniors: e.people.filter((p) => JUNIOR.has(ageGroup(p.dob, seasonYear))).length, sharePct: pct(e.people.length, withAddress), previous: prev, changePct: prev && prev > 0 ? Math.round(((e.people.length - prev) / prev) * 1000) / 10 : null });
  }
  rows.sort((a, b) => b.members - a.members || a.postcode.localeCompare(b.postcode));
  const st = new Map<string, number>(); for (const p of now) if (key(p)) { const s = String(p.state ?? "").trim() || "Unknown"; st.set(s, (st.get(s) ?? 0) + 1); }
  return { total: now.length, withAddress, noAddress: now.length - withAddress, areas: by.size, rows, smallAreas: { areas: smallAreas, members: smallMembers }, byState: [...st].map(([state, members]) => ({ state, members })).sort((a, b) => b.members - a.members), notes: [`Postcodes with fewer than ${MIN_AREA} people are grouped, so no one can be picked out.`, "Addresses are as members entered them. The change column compares with the season before."] };
}

// ── Safety and injuries ────────────────────────────────────────────────────────

export interface IncidentLite { occurredAt: string; category: string; severity: string; status: string }
export interface InjuryLite { occurredAt: string; bodyPart: string; severity: string; status: string; teamId?: string }
export interface SafetyReport {
  from: string; to: string; players: number;
  months: { month: string; incidents: number; injuries: number }[];
  incidents: { total: number; previous: number; changePct: number | null; open: number; openOver30Days: number; highOpen: number; byCategory: { label: string; count: number }[]; bySeverity: { label: string; count: number }[]; byStatus: { label: string; count: number }[] };
  injuries: { total: number; previous: number; changePct: number | null; active: number; per100Players: number | null; byBodyPart: { label: string; count: number }[]; bySeverity: { label: string; count: number }[] };
  /** Injuries by team (only those recorded against a team). Counts only: nobody is named. */
  byTeam: { teamId: string; team: string; injuries: number; active: number; moderateOrWorse: number }[];
  injuriesWithoutTeam: number;
  notes: string[];
}
const CONFIDENTIAL = "Conduct and child safety (confidential)";
const catLabel = (c: string) => (c === "conduct" || c === "child-safety" ? CONFIDENTIAL : c.replace(/-/g, " ").replace(/^./, (x) => x.toUpperCase()));
const tally = (xs: string[], top = 12) => { const m = new Map<string, number>(); for (const x of xs) m.set(x, (m.get(x) ?? 0) + 1); return [...m].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, top); };
const change = (a: number, b: number) => (b > 0 ? Math.round(((a - b) / b) * 1000) / 10 : null);
const monthsBetween = (from: string, to: string) => { const out: string[] = []; let [y, m] = [Number(from.slice(0, 4)), Number(from.slice(5, 7))]; const end = to.slice(0, 7); for (let i = 0; i < 36; i++) { const k = `${y}-${String(m).padStart(2, "0")}`; out.push(k); if (k >= end) break; if (++m > 12) { m = 1; y++; } } return out; };
const shiftYear = (d: string, n: number) => `${Number(d.slice(0, 4)) + n}${d.slice(4)}`;

export function safetyReport(o: { incidents: IncidentLite[]; injuries: InjuryLite[]; from: string; to: string; players: number; today: string; teamName?: (id: string) => string }): SafetyReport {
  const inRange = <T extends { occurredAt: string }>(xs: T[], a: string, b: string) => xs.filter((x) => day(x.occurredAt) >= a && day(x.occurredAt) <= b);
  const pf = shiftYear(o.from, -1), pt = shiftYear(o.to, -1);
  const inc = inRange(o.incidents, o.from, o.to), inj = inRange(o.injuries, o.from, o.to);
  const incPrev = inRange(o.incidents, pf, pt).length, injPrev = inRange(o.injuries, pf, pt).length;
  const open = inc.filter((x) => x.status !== "closed");
  const cut = new Date(Date.parse(`${o.today}T00:00:00Z`) - 30 * 86400000).toISOString().slice(0, 10);
  return {
    from: o.from, to: o.to, players: o.players,
    months: monthsBetween(o.from, o.to).map((m) => ({ month: m, incidents: inc.filter((x) => day(x.occurredAt).startsWith(m)).length, injuries: inj.filter((x) => day(x.occurredAt).startsWith(m)).length })),
    incidents: { total: inc.length, previous: incPrev, changePct: change(inc.length, incPrev), open: open.length, openOver30Days: open.filter((x) => day(x.occurredAt) < cut).length, highOpen: open.filter((x) => x.severity === "high").length, byCategory: tally(inc.map((x) => catLabel(x.category))), bySeverity: tally(inc.map((x) => x.severity)), byStatus: tally(inc.map((x) => x.status)) },
    injuries: { total: inj.length, previous: injPrev, changePct: change(inj.length, injPrev), active: inj.filter((x) => x.status !== "cleared").length, per100Players: o.players > 0 ? Math.round((inj.length / o.players) * 1000) / 10 : null, byBodyPart: tally(inj.map((x) => x.bodyPart.toLowerCase().replace(/^./, (c) => c.toUpperCase())), 8), bySeverity: tally(inj.map((x) => x.severity)) },
    byTeam: [...inj.reduce((m, x) => { if (x.teamId) { const e = m.get(x.teamId) ?? { teamId: x.teamId, team: o.teamName?.(x.teamId) ?? x.teamId, injuries: 0, active: 0, moderateOrWorse: 0 }; e.injuries++; if (x.status !== "cleared") e.active++; if (x.severity !== "minor") e.moderateOrWorse++; m.set(x.teamId, e); } return m; }, new Map<string, { teamId: string; team: string; injuries: number; active: number; moderateOrWorse: number }>()).values()].sort((a, b) => b.injuries - a.injuries || a.team.localeCompare(b.team)),
    injuriesWithoutTeam: inj.filter((x) => !x.teamId).length,
    notes: ["Counts only: nobody is named. Conduct and child-safety reports are shown together so they can't be told apart.", "Compared with the same period a year earlier. Reports only exist for what people have entered."],
  };
}

// ── Engagement ─────────────────────────────────────────────────────────────────

export interface EngReg { memberId: string; season: string; roles: string[] }
export interface SessionLite { startAt: string; status: string; attendance: { status: string }[] }
export interface InviteLite { status: string; response?: string }
export interface EngagementReport {
  season: string; registered: number; newcomers: number; newcomersPct: number; returning: number;
  volunteers: number; volunteersPct: number; playersWhoAlsoHelp: number; multiRole: number;
  training: { sessions: number; withAttendance: number; attendancePct: number | null; byMonth: { month: string; sessions: number; attendancePct: number | null }[] };
  availability: { invites: number; answered: number; responsePct: number | null; inPct: number | null; maybe: number; out: number };
  notes: string[];
}

export function engagementReport(o: { regs: EngReg[]; season: string; sessions: SessionLite[]; invites: InviteLite[]; kinds: (roles: string[]) => { player: boolean; coach: boolean; umpire: boolean; technical: boolean } }): EngagementReport {
  const mine = new Map<string, Set<string>>();
  const firstSeen = new Map<string, number>();
  for (const r of o.regs) { const y = Number(r.season); if (!r.memberId || !Number.isFinite(y)) continue; firstSeen.set(r.memberId, Math.min(firstSeen.get(r.memberId) ?? y, y)); if (r.season === o.season) { const s = mine.get(r.memberId) ?? new Set(); r.roles.forEach((x) => s.add(x)); mine.set(r.memberId, s); } }
  const ids = [...mine.keys()];
  const S = Number(o.season);
  const newcomers = ids.filter((id) => firstSeen.get(id) === S).length;
  let volunteers = 0, both = 0, multi = 0;
  for (const id of ids) {
    const roles = [...mine.get(id)!]; const k = o.kinds(roles);
    const helps = k.coach || k.umpire || k.technical || roles.some((x) => !o.kinds([x]).player);
    if (helps) { volunteers++; if (k.player) both++; }
    if (roles.length > 1) multi++;
  }
  const scored = o.sessions.filter((s) => s.attendance.length > 0);
  const rate = (rows: { status: string }[]) => (rows.length ? pct(rows.filter((a) => a.status === "present" || a.status === "late").length, rows.length) : null);
  const months = [...new Set(o.sessions.map((s) => day(s.startAt).slice(0, 7)).filter(Boolean))].sort();
  const answered = o.invites.filter((i) => i.status === "answered");
  const ins = answered.filter((i) => i.response === "in").length;
  return {
    season: o.season, registered: ids.length, newcomers, newcomersPct: pct(newcomers, ids.length), returning: ids.length - newcomers,
    volunteers, volunteersPct: pct(volunteers, ids.length), playersWhoAlsoHelp: both, multiRole: multi,
    training: { sessions: o.sessions.length, withAttendance: scored.length, attendancePct: rate(scored.flatMap((s) => s.attendance)), byMonth: months.map((m) => ({ month: m, sessions: o.sessions.filter((s) => day(s.startAt).startsWith(m)).length, attendancePct: rate(scored.filter((s) => day(s.startAt).startsWith(m)).flatMap((s) => s.attendance)) })) },
    availability: { invites: o.invites.length, answered: answered.length, responsePct: o.invites.length ? pct(answered.length, o.invites.length) : null, inPct: answered.length ? pct(ins, answered.length) : null, maybe: answered.filter((i) => i.response === "maybe").length, out: answered.filter((i) => i.response === "out").length },
    notes: ["Volunteers are people registered this season as a coach, umpire, official or any role other than player.", "Training attendance counts present and late. Only sessions where attendance was taken are included.", "Match availability is how many asked answered, from the availability requests coaches send."],
  };
}

