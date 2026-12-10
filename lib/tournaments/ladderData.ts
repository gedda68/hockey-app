// Everything a tournament ladder view needs: ladders, progress and the points system in force.
import type { Db } from "mongodb";
import { ladderRulesFrom, withStandardPoints, type PointsSystem } from "@/lib/competitions/pointsSystem";
import { DEFAULT_LADDER_ORDER, describeKnockoutTieBreak, validKnockoutTieBreak, validLadderOrder } from "@/lib/competitions/tieBreaks";
import { computeTournamentLadders, ladderMeta, type Ladder, type LadderMeta } from "./ladders";

type Doc = Record<string, unknown>;
/** The tournament's chosen ladder tie-breaks, or the default. */
export function ladderOrderOf(t: Doc) {
  const v = validLadderOrder(t.ladderOrder);
  return v.ok ? v.value : DEFAULT_LADDER_ORDER;
}

export interface LadderBundle { ladders: Ladder[]; meta: LadderMeta; points: PointsSystem; /** Whether the ladder shows shootout wins and losses. */ shootouts: boolean; title: string; /** How a drawn final or cross-over is settled, in words (empty when none is set). */ knockoutTieBreak: string; ladderOrder: string[] }

/** Logos by entry id: the club's logo, else the association's. Best effort. */
export async function loadEntryLogos(db: Db, tournamentId: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  try {
    const entries = (await db.collection("team_tournament_entries").find({ tournamentId }, { projection: { entryId: 1, clubId: 1, associationId: 1 } }).limit(500).toArray()) as Doc[];
    const clubIds = [...new Set(entries.map((e) => String(e.clubId ?? "")).filter(Boolean))];
    const assocIds = [...new Set(entries.map((e) => String(e.associationId ?? "")).filter(Boolean))];
    const clubs = clubIds.length ? ((await db.collection("clubs").find({ id: { $in: clubIds } }, { projection: { id: 1, logo: 1, iconSrc: 1 } }).limit(500).toArray()) as Doc[]) : [];
    const assocs = assocIds.length ? ((await db.collection("associations").find({ associationId: { $in: assocIds } }, { projection: { associationId: 1, "branding.logoUrl": 1, logo: 1 } }).limit(500).toArray()) as Doc[]) : [];
    const clubLogo = new Map(clubs.map((c) => [String(c.id), String(c.logo || c.iconSrc || "")]));
    const assocLogo = new Map(assocs.map((a) => [String(a.associationId), String((a.branding as Doc | undefined)?.logoUrl || a.logo || "")]));
    for (const e of entries) {
      const logo = clubLogo.get(String(e.clubId ?? "")) || assocLogo.get(String(e.associationId ?? ""));
      if (logo) out.set(String(e.entryId), logo);
    }
  } catch { /* logos are decoration */ }
  return out;
}

export async function loadLadderBundle(db: Db, tournament: Doc, fixtures: Doc[]): Promise<LadderBundle> {
  const points = withStandardPoints(tournament.pointsSystem as Partial<PointsSystem> | undefined);
  const requiresApproval = Boolean(tournament.resultApprovalRequired);
  const logos = await loadEntryLogos(db, String(tournament.tournamentId));
  return {
    ladders: computeTournamentLadders(fixtures, { ladderRules: ladderRulesFrom(points), requiresApproval, adjustments: tournament.pointsAdjustments as never, logos, shootouts: Boolean(points.shootouts), order: ladderOrderOf(tournament) }),
    meta: ladderMeta(fixtures, { requiresApproval, startDate: tournament.startDate as string | undefined }),
    points,
    shootouts: Boolean(points.shootouts),
    title: String(tournament.title ?? ""),
    knockoutTieBreak: describeKnockoutTieBreak(validKnockoutTieBreak(tournament.knockoutTieBreak).ok ? (tournament.knockoutTieBreak as never) : null),
    ladderOrder: ladderOrderOf(tournament),
  };
}
