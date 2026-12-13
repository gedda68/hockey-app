// /api/admin/associations/[associationId]/oversight
//   GET                 every club under this association (and its sub-associations): counts, open incident and case counts,
//                       and setup progress for organisations still being set up. Counts only, never people.
//   GET ?clubId=x       one club's compliance checks as counts and a traffic light (no names, no detail)
// A parent body sees how its clubs are doing, not their private records.
import { dbName } from "@/lib/dbName";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import type { Db } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requireResourceAccess } from "@/lib/auth/middleware";
import { buildClubHealth } from "@/lib/health/clubReport";
import { memberBelongsToClubFilter } from "@/lib/rosters/memberClubQuery";
import { countsOnly, setupSteps, trafficLight, type OrgFacts } from "@/lib/onboarding/rules";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Params = { params: Promise<{ associationId: string }> };
const ROLES = ["super-admin", "association-admin", "assoc-committee", "assoc-registrar"];
const MAX_CLUBS = 300;

async function descendants(db: Db, associationId: string): Promise<{ assocs: Doc[]; clubs: Doc[] }> {
  const assocs = (await db.collection("associations").find({ $or: [{ associationId }, { hierarchy: associationId }] }).project({ associationId: 1, name: 1, code: 1, level: 1, parentAssociationId: 1, branding: 1, positions: 1, feeSchedule: 1, onboarding: 1 }).limit(200).toArray()) as Doc[];
  const ids = assocs.map((a) => String(a.associationId));
  const clubs = (await db.collection("clubs").find({ parentAssociationId: { $in: ids } }).limit(MAX_CLUBS).toArray()) as Doc[];
  return { assocs, clubs };
}

const signedIn = async (db: Db, field: "clubId" | "associationId", id: string, role: string) => {
  const u = (await db.collection("users").findOne({ [field]: id, "roles.role": role, lastLogin: { $ne: null } })) as Doc | null;
  return !!u;
};

async function clubFacts(db: Db, c: Doc): Promise<{ facts: OrgFacts; counts: Record<string, number> }> {
  const clubId = String(c.id ?? c.clubId);
  const [members, active, teams, incidents, breaches, cases, admin] = await Promise.all([
    db.collection("members").countDocuments(memberBelongsToClubFilter(clubId)),
    db.collection("members").countDocuments({ ...memberBelongsToClubFilter(clubId), "membership.status": { $in: ["active", "Active"] } }),
    db.collection("teams").countDocuments({ clubId, status: { $ne: "archived" } }),
    db.collection("club_incidents").countDocuments({ clubId, status: { $ne: "closed" } }),
    db.collection("privacy_incidents").countDocuments({ clubId, status: { $nin: ["closed", "closed_no_notification"] } }),
    db.collection("integrity_cases").countDocuments({ clubId, status: { $ne: "closed" } }),
    signedIn(db, "clubId", clubId, "club-admin"),
  ]);
  // Players registered elsewhere who may also play here this season: shown apart, never added to the member counts.
  const alsoPlayHere = await db.collection("members").countDocuments({ $nor: [memberBelongsToClubFilter(clubId)], secondaryClubs: { $elemMatch: { clubId, seasonYear: { $gte: String(new Date().getFullYear()) } } } });
  const filled = (await db.collection("members").countDocuments({ roleHoldings: { $elemMatch: { orgId: clubId } } })) ;
  return {
    facts: { hasLogo: Boolean(c.logo || c.logoUrl), adminSignedIn: admin, positionsFilled: filled, hasFees: Array.isArray(c.feeSchedule) && c.feeSchedule.length > 0, teams, competitions: 0, members, clubs: 0 },
    counts: { members, activeMembers: active, alsoPlayHere, teams, openIncidents: incidents, openBreaches: breaches, openCases: cases },
  };
}

export async function GET(request: NextRequest, { params }: Params) {
  const { associationId } = await params;
  const denied = await areaGuard("reports", "GET");
  if (denied) return denied;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!ROLES.includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;
  const db = (await clientPromise).db(dbName());
  const { assocs, clubs } = await descendants(db, associationId);
  if (!assocs.some((a) => String(a.associationId) === associationId)) return NextResponse.json({ error: "Association not found" }, { status: 404 });

  const only = new URL(request.url).searchParams.get("clubId");
  if (only) {
    const club = clubs.find((c) => String(c.id ?? c.clubId) === only);
    if (!club) return NextResponse.json({ error: "That club isn't under this association" }, { status: 404 });
    const h = await buildClubHealth(db, only);
    const checks = countsOnly(h.checks);
    return NextResponse.json({ clubId: only, score: h.score, light: trafficLight(checks), checks });
  }

  const nameOf = new Map(assocs.map((a) => [String(a.associationId), String(a.name ?? a.associationId)]));
  const rows: Doc[] = [];
  for (let i = 0; i < clubs.length; i += 6) {
    const batch = await Promise.all(clubs.slice(i, i + 6).map(async (c) => {
      const { facts, counts } = await clubFacts(db, c);
      const setup = setupSteps("club", facts);
      return { clubId: String(c.id ?? c.clubId), name: String(c.name ?? c.id), associationId: String(c.parentAssociationId), associationName: nameOf.get(String(c.parentAssociationId)) ?? "", ...counts, setup: { done: setup.done, total: setup.total, steps: setup.steps }, newlyOnboarded: Boolean(c.onboarding) };
    }));
    rows.push(...batch);
  }
  const total = (k: string) => rows.reduce((n, r) => n + Number(r[k] ?? 0), 0);
  return NextResponse.json({
    associationId, name: nameOf.get(associationId) ?? associationId, truncated: clubs.length >= MAX_CLUBS,
    associations: assocs.map((a) => ({ associationId: a.associationId, name: a.name, level: a.level, clubs: rows.filter((r) => r.associationId === String(a.associationId)).length, newlyOnboarded: Boolean(a.onboarding) })),
    totals: { clubs: rows.length, members: total("members"), activeMembers: total("activeMembers"), alsoPlayHere: total("alsoPlayHere"), teams: total("teams"), openIncidents: total("openIncidents"), openBreaches: total("openBreaches"), openCases: total("openCases") },
    clubs: rows.sort((a, b) => a.name.localeCompare(b.name)),
  });
}
