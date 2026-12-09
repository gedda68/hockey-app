/**
 * GET /api/admin/umpires/available
 *
 * Returns all officials from the association's official register for a given
 * fixture, categorised by whether they have blocking COI issues, warnings only,
 * or are fully clear.
 *
 * Query parameters (all required):
 *   fixtureId            — ID of the league fixture
 *   seasonCompetitionId  — used to resolve the fixture and its association
 *
 * Response shape:
 *   {
 *     fixtureId, seasonCompetitionId, associationId,
 *     available:    OfficialEntry[],   // no blocking issues
 *     hasWarnings:  OfficialEntry[],   // warnings only (e.g. limited availability)
 *     blocked:      OfficialEntry[],   // one or more blocking issues
 *   }
 *
 * OfficialEntry:
 *   { officialRecordId, displayName, memberId, umpireNumber, primaryClubId,
 *     qualificationCodes, levelLabel, allocationAvailability, umpireId,
 *     issues: CoiIssue[] }
 *
 * Requires: competitions.manage | competitions.fixtures
 *           + resource access to the fixture's owningAssociationId
 */

import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import {
  requireAnyPermission,
  requireResourceAccess,
} from "@/lib/auth/middleware";
import {
  evaluateFixtureUmpireAssignments,
  type ProposedUmpireSlot,
  type CoiIssue,
} from "@/lib/officiating/umpireCoiAndAvailability";
import { rankCandidates, workloadIssues, type Ranked, type WorkloadIssue } from "@/lib/officiating/allocation";
import { suitabilityForSlot } from "@/lib/officiating/suitabilityFacts";

const REGISTER_COL = "association_official_register";

export interface OfficialEntry {
  officialRecordId: string;
  displayName: string;
  memberId: string | null;
  umpireNumber: string | null;
  primaryClubId: string | null;
  qualificationCodes: string[];
  levelLabel: string | null;
  allocationAvailability: string;
  /** The id value as it should be stored on fixture slots (memberId preferred). */
  umpireId: string;
  issues: CoiIssue[];
  /** Registered with another association: a guest here (ranked behind home umpires). */
  guest?: boolean;
  homeAssociationId?: string;
  /** Credential and level check for this match (never blocks the list; the assign step enforces it). */
  suitability: "suitable" | "warning" | "blocked";
  suitabilityIssues: string[];
  workload: WorkloadIssue[];
  gamesThisSeason: number;
  score: number;
  tier: Ranked["tier"];
}

export async function GET(request: NextRequest) {
  const areaDenied = await areaGuard("fixtures", "GET");
  if (areaDenied) return areaDenied;

  const { response } = await requireAnyPermission(request, [
    "competitions.manage",
    "competitions.fixtures",
  ]);
  if (response) return response;

  const { searchParams } = new URL(request.url);
  const fixtureId = searchParams.get("fixtureId")?.trim();
  const seasonCompetitionId = searchParams.get("seasonCompetitionId")?.trim();

  if (!fixtureId || !seasonCompetitionId) {
    return NextResponse.json(
      { error: "fixtureId and seasonCompetitionId are required" },
      { status: 400 },
    );
  }

  const client = await clientPromise;
  const db = client.db();

  // ── Load fixture ────────────────────────────────────────────────────────────
  const fixture = await db.collection("league_fixtures").findOne({
    fixtureId,
    seasonCompetitionId,
  });
  if (!fixture) {
    return NextResponse.json({ error: "Fixture not found" }, { status: 404 });
  }

  const associationId = String(fixture.owningAssociationId ?? "");
  const homeTeamId = String(fixture.homeTeamId ?? "");
  const awayTeamId = String(fixture.awayTeamId ?? "");

  // ── Scope check ─────────────────────────────────────────────────────────────
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;

  // ── Load all active officials for the association ────────────────────────────
  const homeRows = await db
    .collection(REGISTER_COL)
    .find({ associationId, isActive: { $ne: false } })
    .sort({ displayName: 1 })
    .toArray();

  // Guests: officials registered with another association who are willing to travel (unless ?guests=0).
  let guestRows: typeof homeRows = [];
  if (searchParams.get("guests") !== "0") {
    const ours = new Set(homeRows.flatMap((r) => [String(r.memberId ?? ""), String(r.umpireNumber ?? "")]).filter(Boolean));
    guestRows = (await db.collection(REGISTER_COL)
      .find({ associationId: { $ne: associationId }, isActive: { $ne: false }, guestAvailable: { $ne: false }, allocationAvailability: { $ne: "unavailable" } })
      .sort({ displayName: 1 }).limit(300).toArray())
      .filter((r) => ![String(r.memberId ?? ""), String(r.umpireNumber ?? "")].some((k) => k && ours.has(k)));
  }
  const guestIdx = new Set(guestRows.map((r) => String(r._id)));
  const registerRows = [...homeRows, ...guestRows];

  if (registerRows.length === 0) {
    return NextResponse.json({
      fixtureId,
      seasonCompetitionId,
      associationId,
      available: [],
      hasWarnings: [],
      blocked: [],
    });
  }

  // ── Build proposed slot array for batch COI evaluation ─────────────────────
  // We use a generic umpireType here — COI doesn't depend on slot type.
  const proposedUmpires: ProposedUmpireSlot[] = registerRows.map((row) => {
    // Prefer memberId as the canonical umpireId; fall back to umpireNumber.
    const umpireId =
      (typeof row.memberId === "string" && row.memberId.trim()
        ? row.memberId.trim()
        : null) ??
      (typeof row.umpireNumber === "string" && row.umpireNumber.trim()
        ? row.umpireNumber.trim()
        : String(row.officialRecordId ?? ""));
    return {
      umpireType: "umpire",
      umpireId,
    };
  });

  // ── Run batch COI evaluation ────────────────────────────────────────────────
  const { slots } = await evaluateFixtureUmpireAssignments(db, {
    associationId,
    homeTeamId,
    awayTeamId,
    proposedUmpires,
    scheduledStart: (fixture.scheduledStart as string | null | undefined) ?? null,
  });

  // ── Build a map from umpireId → issues ─────────────────────────────────────
  const issuesByUmpireId = new Map<string, CoiIssue[]>();
  for (const slot of slots) {
    issuesByUmpireId.set(slot.umpireId, [
      ...slot.blockingIssues,
      ...slot.warnings,
    ]);
  }

  // ── Workload: the other games each official already has around this one ───
  const start = (fixture.scheduledStart as string | null | undefined) ?? null;
  const ids = proposedUmpires.map((p) => p.umpireId);
  const around = start
    ? await db.collection("league_fixtures").find({
        owningAssociationId: associationId,
        fixtureId: { $ne: fixtureId },
        "umpires.umpireId": { $in: ids },
        scheduledStart: { $gte: new Date(new Date(start).getTime() - 7 * 86400000).toISOString(), $lte: new Date(new Date(start).getTime() + 7 * 86400000).toISOString() },
      }).project({ scheduledStart: 1, umpires: 1 }).toArray()
    : [];
  const gamesBy = new Map<string, { start: string }[]>();
  for (const f of around) for (const u of (f.umpires as { umpireId?: string }[] | undefined) ?? []) {
    if (u.umpireId && f.scheduledStart) gamesBy.set(u.umpireId, [...(gamesBy.get(u.umpireId) ?? []), { start: String(f.scheduledStart) }]);
  }
  const seasonCounts = new Map<string, number>();
  const seasonGames = await db.collection("league_fixtures").find({ seasonCompetitionId, "umpires.umpireId": { $in: ids } }).project({ umpires: 1 }).toArray();
  for (const f of seasonGames) for (const u of (f.umpires as { umpireId?: string }[] | undefined) ?? []) if (u.umpireId) seasonCounts.set(u.umpireId, (seasonCounts.get(u.umpireId) ?? 0) + 1);

  // ── Credentials for this match: level needed against level held ──────────
  const ctx = { seasonCompetitionId, matchLevel: (fixture.matchLevel as string | undefined) ?? undefined, umpireType: "umpire" };
  const suit = new Map<string, Awaited<ReturnType<typeof suitabilityForSlot>>>();
  for (let i = 0; i < ids.length; i += 10) {
    await Promise.all(ids.slice(i, i + 10).map(async (id) => { suit.set(id, await suitabilityForSlot(db, associationId, id, ctx, new Date(), start ? new Date(start) : new Date())); }));
  }

  // ── Categorise officials ────────────────────────────────────────────────────
  const available: OfficialEntry[] = [];
  const hasWarnings: OfficialEntry[] = [];
  const blocked: OfficialEntry[] = [];

  for (let i = 0; i < registerRows.length; i++) {
    const row = registerRows[i];
    const proposed = proposedUmpires[i];
    const issues = issuesByUmpireId.get(proposed.umpireId) ?? [];

    const entry: OfficialEntry = {
      officialRecordId: String(row.officialRecordId ?? ""),
      displayName: String(row.displayName ?? ""),
      memberId: typeof row.memberId === "string" ? row.memberId.trim() || null : null,
      umpireNumber:
        typeof row.umpireNumber === "string" ? row.umpireNumber.trim() || null : null,
      primaryClubId:
        typeof row.primaryClubId === "string" ? row.primaryClubId.trim() || null : null,
      qualificationCodes: Array.isArray(row.qualificationCodes)
        ? (row.qualificationCodes as unknown[]).map(String)
        : [],
      levelLabel:
        typeof row.levelLabel === "string" ? row.levelLabel.trim() || null : null,
      allocationAvailability:
        typeof row.allocationAvailability === "string"
          ? row.allocationAvailability
          : "available",
      umpireId: proposed.umpireId,
      ...(guestIdx.has(String(row._id)) ? { guest: true, homeAssociationId: String(row.associationId ?? "") } : {}),
      issues,
      suitability: "suitable",
      suitabilityIssues: [],
      workload: [],
      gamesThisSeason: 0,
      score: 0,
      tier: "possible",
    };
    const su = suit.get(proposed.umpireId);
    entry.suitability = su?.verdict ?? "suitable";
    entry.suitabilityIssues = su?.issues.map((x) => x.message) ?? [];
    entry.workload = workloadIssues(gamesBy.get(proposed.umpireId) ?? [], start);
    entry.gamesThisSeason = seasonCounts.get(proposed.umpireId) ?? 0;

    const hasBlocking = issues.some((i) => i.severity === "block");
    const hasWarnOnly = !hasBlocking && issues.some((i) => i.severity === "warn");

    if (hasBlocking) {
      blocked.push(entry);
    } else if (hasWarnOnly) {
      hasWarnings.push(entry);
    } else {
      available.push(entry);
    }
  }

  const all = [...available, ...hasWarnings, ...blocked];
  const ranked = rankCandidates(all.map((e) => ({
    id: e.umpireId,
    blocked: e.issues.some((i) => i.severity === "block"),
    coiWarnings: e.issues.filter((i) => i.severity === "warn").length,
    suitability: e.suitability,
    heldRank: suit.get(e.umpireId)?.heldRank ?? 0,
    minRank: su_min(suit.get(e.umpireId)),
    workload: e.workload,
    gamesThisSeason: e.gamesThisSeason,
    allocationAvailability: e.allocationAvailability,
  })));
  const byId = new Map(ranked.map((r) => [r.id, r]));
  for (const e of all) { const r = byId.get(e.umpireId); if (r) { e.score = r.score - (e.guest ? 25 : 0); e.tier = r.tier; } }
  // Home umpires first: a guest ranks behind them unless they are clearly the better fit.
  ranked.sort((a, b) => ((all.find((e) => e.umpireId === b.id)?.score ?? 0) - (all.find((e) => e.umpireId === a.id)?.score ?? 0)));

  return NextResponse.json({
    fixtureId,
    seasonCompetitionId,
    associationId,
    available,
    hasWarnings,
    blocked,
    /** Everyone, best first: who to try for this slot. */
    suggested: ranked.map((r) => all.find((e) => e.umpireId === r.id)).filter(Boolean),
  });
}

const su_min = (s?: { minRank?: number }) => s?.minRank ?? 0;
