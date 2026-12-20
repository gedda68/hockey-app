// POST /api/admin/associations/[associationId]/season-rollover/competitions
//   { fromSeason: "2026", apply?: boolean, feePercent?: number, includeFees?: boolean,
//     seasonCompetitionIds?: string[], options?: { [seasonCompetitionId]: { mode: "same"|"tiers", promote, relegate, stay?: teamId[] } } }
// Promotion and relegation is optional. A competition that has switched it on starts with its own numbers; the options
// above override them, and "stay" keeps named teams in their division.
// Without apply it only returns the plan. With apply it creates exactly what the plan lists, recomputed on the server:
// the next season's competitions (as drafts), their teams (empty rosters) and the next season's fees. Nothing is
// overwritten: anything that already exists is skipped. Member renewals stay on the existing season-rollover route.
import { dbName } from "@/lib/dbName";
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { computeSeasonCompetitionStandings } from "@/lib/competitions/standings";
import { readPromotionRelegation, rolloverOptionFor } from "@/lib/competitions/promotionRelegation";
import { DEFAULT_OPTION, nextSeason, nextSeasonCompetitionDoc, nextSeasonFees, nextSeasonTeamDoc, planCompetition, type FeeEntry, type RolloverOption } from "@/lib/season/rollover";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Ctx = { params: Promise<{ associationId: string }> };

const cleanOption = (o: unknown): RolloverOption => {
  const x = (o ?? {}) as Partial<RolloverOption>;
  const n = (v: unknown, d: number) => (Number.isFinite(Number(v)) ? Math.min(20, Math.max(0, Math.floor(Number(v)))) : d);
  const stay = Array.isArray(x.stay) ? [...new Set(x.stay.map(String))].slice(0, 500) : [];
  return { mode: x.mode === "tiers" ? "tiers" : "same", promote: n(x.promote, DEFAULT_OPTION.promote), relegate: n(x.relegate, DEFAULT_OPTION.relegate), ...(stay.length ? { stay } : {}) };
};

async function POST_handler(request: NextRequest, { params }: Ctx) {
  const denied = await areaGuard("competitions", "POST");
  if (denied) return denied;
  const auth = await requirePermission(request, "competitions.manage");
  if (auth.response) return auth.response;
  const { associationId } = await params;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;

  const b = (await request.json().catch(() => ({}))) as Doc;
  const from = String(b.fromSeason ?? "").trim();
  const to = nextSeason(from);
  if (!to) return NextResponse.json({ error: "Give the season to roll over from as a four-digit year" }, { status: 400 });
  const apply = b.apply === true;
  const db = (await clientPromise).db(dbName());
  const now = new Date().toISOString();

  const all = (await db.collection("season_competitions").find({ owningAssociationId: associationId }).toArray()) as Doc[];
  const existingIds = new Set(all.map((s) => String(s.seasonCompetitionId)));
  const chosen = Array.isArray(b.seasonCompetitionIds) ? new Set((b.seasonCompetitionIds as unknown[]).map(String)) : null;
  const sources = all.filter((s) => String(s.season) === from && (!chosen || chosen.has(String(s.seasonCompetitionId))));
  const compNames = new Map((await db.collection("competitions").find({ competitionId: { $in: sources.map((s) => s.competitionId) } }).project({ competitionId: 1, name: 1 }).toArray()).map((c) => [String(c.competitionId), String(c.name ?? "")]));
  const options = (b.options ?? {}) as Record<string, unknown>;

  const plans = [];
  for (const sc of sources) {
    const teams = (await db.collection("teams").find({ seasonCompetitionId: sc.seasonCompetitionId }).toArray()) as Doc[];
    const own = rolloverOptionFor(readPromotionRelegation(sc.promotionRelegation));
    const option = cleanOption(options[String(sc.seasonCompetitionId)] ?? own);
    const ladder = option.mode === "tiers"
      ? (await computeSeasonCompetitionStandings({ db, seasonCompetitionId: String(sc.seasonCompetitionId), ladderRules: sc.ladderRules ?? null, requiresResultApproval: Boolean(sc.resultApprovalRequired), publishedOnly: false })).map((r) => r.teamId)
      : [];
    const name = String(sc.displayName || sc.competitionName || compNames.get(String(sc.competitionId)) || sc.seasonCompetitionId);
    plans.push({ sc, teams, plan: planCompetition(sc, teams, ladder, from, to, option, existingIds, name) });
  }

  const assoc = (await db.collection("associations").findOne({ associationId })) as Doc | null;
  const clubs = (await db.collection("clubs").find({ parentAssociationId: associationId }).project({ id: 1, name: 1, feeSchedule: 1 }).toArray()) as Doc[];
  const pct = Number(b.feePercent) || 0;
  const feePlans = b.includeFees === false ? [] : [
    { kind: "association" as const, id: associationId, name: String(assoc?.name ?? associationId), ...nextSeasonFees(assoc?.feeSchedule as FeeEntry[] | undefined, from, to, pct) },
    ...clubs.map((c) => ({ kind: "club" as const, id: String(c.id), name: String(c.name ?? c.id), ...nextSeasonFees(c.feeSchedule as FeeEntry[] | undefined, from, to, pct) })),
  ].filter((f) => f.add.length || f.skipped);

  const summary = {
    fromSeason: from, toSeason: to, applied: apply,
    competitions: plans.map(({ plan }) => ({ ...plan, created: false })),
    fees: feePlans.map((f) => ({ kind: f.kind, id: f.id, name: f.name, add: f.add, skipped: f.skipped })),
  };

  if (apply) {
    for (let i = 0; i < plans.length; i++) {
      const { sc, teams, plan } = plans[i];
      if (plan.exists) continue;
      await db.collection("season_competitions").insertOne(nextSeasonCompetitionDoc(sc, plan, from, to, auth.user.userId, now));
      const have = new Set((await db.collection("teams").find({ teamId: { $in: plan.teams.map((t) => t.newTeamId) } }).project({ teamId: 1 }).toArray()).map((t) => String(t.teamId)));
      const docs = plan.teams.filter((t) => !have.has(t.newTeamId)).map((t) => nextSeasonTeamDoc(teams.find((x) => String(x.teamId) === t.teamId) as Doc, t, plan, from, to, now));
      if (docs.length) await db.collection("teams").insertMany(docs);
      summary.competitions[i].created = true;
    }
    for (const f of feePlans) {
      if (!f.add.length) continue;
      await db.collection(f.kind === "association" ? "associations" : "clubs").updateOne(f.kind === "association" ? { associationId } : { id: f.id }, { $push: { feeSchedule: { $each: f.add } } } as never);
    }
  }
  return NextResponse.json(summary);
}

export const POST = auditedRoute(POST_handler);
