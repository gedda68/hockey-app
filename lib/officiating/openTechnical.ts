// lib/officiating/openTechnical.ts — technical roles still to be filled in competitions and tournaments the person's
// association takes part in, that they hold the role for. They can say they can do it; the coordinator appoints.
import type { Db } from "mongodb";
import { REGISTER_COL, loadTechRoles } from "@/lib/officiating/technicalRegister";
import { loadOfficialsScope, UMPIRE_ROLE } from "@/lib/officiating/officialsScope";
import { APPOINTMENTS_COL, TECH_INTEREST_COL, competitionPositions, matchPositions, participatingAssociations, type TechRequirement } from "@/lib/officiating/technicalPositions";

type Doc = Record<string, unknown>;

export interface OpenTechnical {
  seasonCompetitionId: string; competitionName: string; associationId: string; roleKey: string; roleLabel: string;
  scope: "competition" | "match"; open: number; /** For match roles, how many upcoming matches still need one. */ matches?: number; interested: boolean;
}

export async function openTechnicalFor(db: Db, memberId: string, now: Date = new Date()): Promise<OpenTechnical[]> {
  const mine = (await db.collection(REGISTER_COL).find({ memberId, isActive: { $ne: false } }, { projection: { associationId: 1, roleKeys: 1 } }).limit(20).toArray()) as Doc[];
  const myAssocs = new Set(mine.map((m) => String(m.associationId)));
  const roleKeys = new Set(mine.flatMap((m) => (m.roleKeys as string[] | undefined) ?? []));
  const umpireRows = (await db.collection("association_official_register").find({ memberId, isActive: { $ne: false } }, { projection: { associationId: 1 } }).limit(20).toArray()) as Doc[];
  if (umpireRows.length) roleKeys.add("umpire"); // an umpire can put their hand up to umpire a tournament
  for (const u of umpireRows) myAssocs.add(String(u.associationId));

  const comps: Doc[] = (await db.collection("season_competitions").find({ "technicalRequirements.0": { $exists: true }, status: { $in: ["draft", "published", "in_progress"] } }, { projection: { seasonCompetitionId: 1, owningAssociationId: 1, participatingAssociationIds: 1, technicalRequirements: 1, displayName: 1, name: 1 } }).limit(200).toArray()) as Doc[];
  // Representative tournaments that need officials, shaped like a competition for the loop below.
  const today = now.toISOString().slice(0, 10);
  const reps = (await db.collection("rep_tournaments").find({ "technicalRequirements.0": { $exists: true }, endDate: { $gte: today } }, { projection: { tournamentId: 1 } }).limit(100).toArray()) as Doc[];
  for (const r of reps) { const sc = await loadOfficialsScope(db, String(r.tournamentId)); if (sc) comps.push(sc.doc); }
  const interest = (await db.collection(TECH_INTEREST_COL).find({ memberId, withdrawnAt: null }).limit(500).toArray()) as Doc[];
  const keen = new Set(interest.map((i) => `${i.seasonCompetitionId}|${i.roleKey}`));
  const out: OpenTechnical[] = [];

  for (const c of comps) {
    const id = String(c.seasonCompetitionId), host = String(c.owningAssociationId);
    const reqs = (c.technicalRequirements as TechRequirement[]).filter((r) => roleKeys.has(r.roleKey));
    if (!reqs.length) continue;
    const explicit = (c.participatingAssociationIds as string[] | undefined) ?? [];
    let takesPart = myAssocs.has(host) || explicit.some((a) => myAssocs.has(a));
    let assocs: string[] | null = null;
    if (!takesPart) { assocs = await participatingAssociations(db, { seasonCompetitionId: id, owningAssociationId: host, participatingAssociationIds: explicit, _rep: c._rep === true }); takesPart = assocs.some((a) => myAssocs.has(a)); }
    if (!takesPart) continue;

    const isRep = c._rep === true;
    const roles = isRep ? [...(await loadTechRoles(db, host)), UMPIRE_ROLE] : await loadTechRoles(db, host);
    const label = (k: string) => roles.find((r) => r.key === k)?.label ?? k;
    const appts = (await db.collection(APPOINTMENTS_COL).find({ seasonCompetitionId: id }, { projection: { roleKey: 1, memberId: 1, status: 1 } }).limit(500).toArray()) as unknown as { roleKey: string; memberId: string; status: string; appointmentId: string }[];
    const already = new Set(appts.filter((a) => a.memberId === memberId).map((a) => a.roleKey));
    const name = String(c.displayName ?? c.name ?? id);

    for (const p of competitionPositions(reqs, appts as never)) {
      if (p.open > 0 && !already.has(p.roleKey)) out.push({ seasonCompetitionId: id, competitionName: name, associationId: host, roleKey: p.roleKey, roleLabel: label(p.roleKey), scope: "competition", open: p.open, interested: keen.has(`${id}|${p.roleKey}`) });
    }
    if (!isRep && reqs.some((r) => r.scope === "match")) {
      const fx = (await db.collection("league_fixtures").find({ seasonCompetitionId: id, scheduledStart: { $gte: now.toISOString() } }, { projection: { fixtureId: 1, status: 1, umpires: 1 } }).limit(500).toArray()) as unknown as { fixtureId: string; status?: string; umpires?: unknown }[];
      const short = matchPositions(reqs, fx);
      for (const r of reqs.filter((x) => x.scope === "match")) {
        const n = short.filter((s) => s.roleKey === r.roleKey).length;
        if (n > 0 && !already.has(r.roleKey)) out.push({ seasonCompetitionId: id, competitionName: name, associationId: host, roleKey: r.roleKey, roleLabel: label(r.roleKey), scope: "match", open: n, matches: n, interested: keen.has(`${id}|${r.roleKey}`) });
      }
    }
  }
  return out;
}
