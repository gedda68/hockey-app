// lib/rep/origins.ts
// Where a selected player came from, for the selectors' board. A city or regional team shows the player's CLUB (logo and
// colours); a state team, whose players come through the associations below it, shows the player's ASSOCIATION.
// Worked out when the board loads and never saved with the roster.
import type { Db } from "mongodb";

type Doc = Record<string, unknown>;

export interface Origin { kind: "club" | "association"; id: string; name: string; logo?: string; primary: string; secondary: string }
export interface RosterPerson { name?: string; club?: string; playerId?: string }

const DEFAULT_PRIMARY = "#06054e";
const DEFAULT_SECONDARY = "#e2e8f0";
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");
const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();

export function clubOrigin(c: Doc): Origin {
  const colors = (c.colors ?? {}) as Record<string, unknown>;
  return {
    kind: "club", id: str(c.id), name: str(c.name) || str(c.title),
    logo: str(c.logo) || str(c.iconSrc) || undefined,
    primary: str(colors.primaryColor) || str(colors.primary) || str(c.primaryColor) || DEFAULT_PRIMARY,
    secondary: str(colors.secondaryColor) || str(colors.secondary) || str(c.secondaryColor) || DEFAULT_SECONDARY,
  };
}

export function associationOrigin(a: Doc): Origin {
  const b = (a.branding ?? {}) as Record<string, unknown>;
  return {
    kind: "association", id: str(a.associationId), name: str(a.name),
    logo: str(b.logoUrl) || str(a.logo) || undefined,
    primary: str(b.primaryColor) || str(a.primaryColor) || DEFAULT_PRIMARY,
    secondary: str(b.secondaryColor) || str(a.secondaryColor) || DEFAULT_SECONDARY,
  };
}

/** Key a person is looked up by on the board: the member id when there is one, else the name and club. */
export const originKey = (p: RosterPerson) => (p.playerId ? `m:${p.playerId}` : `n:${norm(p.name ?? "")}|${norm(p.club ?? "")}`);

/** True when other associations sit below this one, so its players come through those associations. */
export async function isStateStyle(db: Db, associationId: string | null): Promise<boolean> {
  if (!associationId) return false;
  return (await db.collection("associations").countDocuments({ parentAssociationId: associationId }, { limit: 1 })) > 0;
}

export async function resolveOrigins(db: Db, associationId: string | null, people: RosterPerson[]): Promise<Record<string, Origin>> {
  const out: Record<string, Origin> = {};
  if (!people.length) return out;
  const stateStyle = await isStateStyle(db, associationId);

  const ids = [...new Set(people.map((p) => p.playerId).filter((x): x is string => !!x))];
  const members = ids.length ? ((await db.collection("members").find({ memberId: { $in: ids } }, { projection: { memberId: 1, clubId: 1, "membership.clubId": 1 } }).toArray()) as Doc[]) : [];
  const clubOfMember = new Map(members.map((m) => [str(m.memberId), str((m.membership as Doc | undefined)?.clubId) || str(m.clubId)]));

  const allClubs = (await db.collection("clubs").find({}, { projection: { id: 1, name: 1, title: 1, logo: 1, iconSrc: 1, colors: 1, associationId: 1, parentAssociationId: 1 } }).limit(5000).toArray()) as Doc[];
  const clubById = new Map(allClubs.map((c) => [str(c.id), c]));
  const clubByName = new Map(allClubs.map((c) => [norm(str(c.name) || str(c.title)), c]));

  const clubFor = (p: RosterPerson): Doc | undefined => {
    const byMember = p.playerId ? clubById.get(clubOfMember.get(p.playerId) ?? "") : undefined;
    return byMember ?? clubByName.get(norm(p.club ?? ""));
  };

  let assocById = new Map<string, Doc>();
  if (stateStyle) {
    const wanted = new Set<string>();
    for (const p of people) { const c = clubFor(p); const a = c ? str(c.associationId) || str(c.parentAssociationId) : ""; if (a) wanted.add(a); }
    const rows = wanted.size ? ((await db.collection("associations").find({ associationId: { $in: [...wanted] } }, { projection: { associationId: 1, name: 1, branding: 1 } }).toArray()) as Doc[]) : [];
    assocById = new Map(rows.map((a) => [str(a.associationId), a]));
  }

  for (const p of people) {
    const c = clubFor(p);
    if (!c) continue;
    if (stateStyle) {
      const a = assocById.get(str(c.associationId) || str(c.parentAssociationId));
      if (a) { out[originKey(p)] = associationOrigin(a); continue; }
    }
    out[originKey(p)] = clubOrigin(c);
  }
  return out;
}

/** Drop the looked-up origin from a person before the roster is saved. */
export function withoutOrigin<T extends object>(p: T): T {
  const { origin: _origin, ...rest } = p as T & { origin?: unknown }; // eslint-disable-line @typescript-eslint/no-unused-vars
  return rest as T;
}
export function stripRosterOrigins<T extends { teams?: unknown; shadowPlayers?: unknown; withdrawn?: unknown }>(r: T): T {
  const list = (v: unknown) => (Array.isArray(v) ? v.map((p) => (p && typeof p === "object" ? withoutOrigin(p) : p)) : v);
  const teams = Array.isArray(r.teams) ? r.teams.map((t) => (t && typeof t === "object" ? { ...t, players: list((t as { players?: unknown }).players) } : t)) : r.teams;
  return { ...r, teams, shadowPlayers: list(r.shadowPlayers), withdrawn: list(r.withdrawn) };
}
