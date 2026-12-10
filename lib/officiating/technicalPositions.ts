// lib/officiating/technicalPositions.ts — which technical roles a competition or tournament needs filled, who fills them,
// and what is still open. Set when the competition is created: some roles are needed once for the whole competition (a
// tournament director), others at every match (a timing judge). The pool of people is the technical registers of the
// associations taking part, so a tournament draws on officials from all of them.
import type { Db } from "mongodb";
import { REGISTER_COL, type TechRole } from "@/lib/officiating/technicalRegister";

type Doc = Record<string, unknown>;
export const APPOINTMENTS_COL = "competition_technical_appointments";
export const TECH_INTEREST_COL = "technical_interest";

export type PositionScope = "competition" | "match";
export interface TechRequirement { roleKey: string; scope: PositionScope; count: number }

/** Cleans a submitted requirement list against the association's role list. */
export function validRequirements(raw: unknown, roles: TechRole[]): { ok: true; value: TechRequirement[] } | { ok: false; error: string } {
  if (!Array.isArray(raw)) return { ok: false, error: "Send a list of requirements." };
  if (raw.length > 40) return { ok: false, error: "Keep the list to 40 requirements or fewer." };
  const out: TechRequirement[] = [];
  for (const r of raw) {
    const o = (r ?? {}) as Doc;
    const roleKey = String(o.roleKey ?? "");
    const scope: PositionScope | null = o.scope === "competition" || o.scope === "match" ? o.scope : null;
    const count = Number(o.count);
    if (!roles.some((x) => x.key === roleKey)) return { ok: false, error: `"${roleKey}" is not one of this association's technical roles.` };
    if (!scope) return { ok: false, error: "Each requirement is for the whole competition or for every match." };
    if (!Number.isInteger(count) || count < 1 || count > 20) return { ok: false, error: "How many are needed must be a whole number from 1 to 20." };
    if (out.some((x) => x.roleKey === roleKey && x.scope === scope)) return { ok: false, error: "A role can only be listed once for each of competition and match." };
    out.push({ roleKey, scope, count });
  }
  return { ok: true, value: out };
}

export interface Appointment { appointmentId: string; roleKey: string; memberId: string; displayName?: string; status: string }
export interface CompetitionPosition { roleKey: string; required: number; filled: number; open: number }
export interface MatchPosition { fixtureId: string; roleKey: string; required: number; filled: number; open: number }

const active = (status: string | undefined) => status !== "declined";

/** Competition-wide roles: required against appointed (declined ones do not count). */
export function competitionPositions(reqs: TechRequirement[], appointments: Appointment[]): CompetitionPosition[] {
  return reqs.filter((r) => r.scope === "competition").map((r) => {
    const filled = appointments.filter((a) => a.roleKey === r.roleKey && active(a.status)).length;
    return { roleKey: r.roleKey, required: r.count, filled, open: Math.max(0, r.count - filled) };
  });
}

/** Match-level roles: for each upcoming match, what is needed against the slots filled with that role. Only matches still short are returned. */
export function matchPositions(reqs: TechRequirement[], fixtures: { fixtureId: string; status?: string; umpires?: unknown }[]): MatchPosition[] {
  const out: MatchPosition[] = [];
  for (const f of fixtures) {
    if (f.status === "cancelled" || f.status === "completed") continue;
    const slots = Array.isArray(f.umpires) ? (f.umpires as Doc[]) : [];
    for (const r of reqs.filter((x) => x.scope === "match")) {
      const filled = slots.filter((s) => s.roleKey === r.roleKey && s.allocationStatus !== "declined").length;
      if (filled < r.count) out.push({ fixtureId: f.fixtureId, roleKey: r.roleKey, required: r.count, filled, open: r.count - filled });
    }
  }
  return out;
}

/** The associations taking part: the host, any listed explicitly, and those of the clubs behind the teams in its fixtures. */
export async function participatingAssociations(db: Db, comp: { seasonCompetitionId: string; owningAssociationId: string; participatingAssociationIds?: string[]; _rep?: boolean }): Promise<string[]> {
  const ids = new Set<string>([comp.owningAssociationId, ...(comp.participatingAssociationIds ?? [])].filter(Boolean));
  if (comp._rep) {
    // A rep tournament: the associations behind the clubs whose teams are entered.
    const entries = (await db.collection("team_tournament_entries").find({ tournamentId: comp.seasonCompetitionId, status: { $nin: ["withdrawn", "draft"] } }, { projection: { clubId: 1 } }).limit(2000).toArray()) as Doc[];
    const clubIds = [...new Set(entries.map((e) => String(e.clubId)).filter(Boolean))];
    if (clubIds.length) {
      const clubs = (await db.collection("clubs").find({ $or: [{ id: { $in: clubIds } }, { clubId: { $in: clubIds } }] }, { projection: { parentAssociationId: 1 } }).limit(2000).toArray()) as Doc[];
      for (const c of clubs) if (typeof c.parentAssociationId === "string" && c.parentAssociationId) ids.add(c.parentAssociationId);
    }
    return [...ids];
  }
  const fx = (await db.collection("league_fixtures").find({ seasonCompetitionId: comp.seasonCompetitionId }, { projection: { homeTeamId: 1, awayTeamId: 1 } }).limit(3000).toArray()) as Doc[];
  const teamIds = [...new Set(fx.flatMap((f) => [f.homeTeamId, f.awayTeamId]).filter((t): t is string => typeof t === "string" && !!t))];
  if (teamIds.length) {
    const teams = (await db.collection("teams").find({ teamId: { $in: teamIds } }, { projection: { clubId: 1, associationId: 1 } }).limit(2000).toArray()) as Doc[];
    for (const t of teams) if (typeof t.associationId === "string" && t.associationId) ids.add(t.associationId);
    const clubIds = [...new Set(teams.filter((t) => !t.associationId).map((t) => String(t.clubId ?? "")).filter(Boolean))];
    if (clubIds.length) {
      const clubs = (await db.collection("clubs").find({ $or: [{ id: { $in: clubIds } }, { clubId: { $in: clubIds } }] }, { projection: { parentAssociationId: 1, associationId: 1 } }).limit(2000).toArray()) as Doc[];
      for (const c of clubs) { const a = c.parentAssociationId ?? c.associationId; if (typeof a === "string" && a) ids.add(a); }
    }
  }
  return [...ids];
}

export interface PoolPerson { memberId: string; displayName: string; associationId: string; roleKeys: string[] }

/** Everyone on a participating association's technical register, optionally only those holding a role. */
export async function technicalPool(db: Db, associationIds: string[], roleKey?: string, includeUmpires = false): Promise<PoolPerson[]> {
  if (roleKey === "umpire") return umpirePool(db, associationIds);
  const rows = (await db.collection(REGISTER_COL).find({ associationId: { $in: associationIds }, isActive: { $ne: false }, ...(roleKey ? { roleKeys: roleKey } : {}) }, { projection: { memberId: 1, displayName: 1, associationId: 1, roleKeys: 1 } }).limit(2000).toArray()) as Doc[];
  const tech = rows.map((r) => ({ memberId: String(r.memberId), displayName: String(r.displayName ?? r.memberId), associationId: String(r.associationId), roleKeys: (r.roleKeys as string[] | undefined) ?? [] }));
  return includeUmpires && !roleKey ? [...tech, ...(await umpirePool(db, associationIds))] : tech;
}

/** Umpires on the participating associations' official registers. */
export async function umpirePool(db: Db, associationIds: string[]): Promise<PoolPerson[]> {
  const rows = (await db.collection("association_official_register").find({ associationId: { $in: associationIds }, isActive: { $ne: false } }, { projection: { memberId: 1, displayName: 1, associationId: 1 } }).limit(3000).toArray()) as Doc[];
  return rows.filter((r) => r.memberId).map((r) => ({ memberId: String(r.memberId), displayName: String(r.displayName ?? r.memberId), associationId: String(r.associationId), roleKeys: ["umpire"] }));
}
