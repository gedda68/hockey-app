// lib/audit/historyQuery.ts
// Builds the MongoDB filter for the change history, limited to what the caller may see.
//   - platform administrators: everything, optionally narrowed to one association or club;
//   - association administrators: their association and the clubs under it;
//   - club administrators: their own club.

import type { Filter, Document } from "mongodb";

export interface HistoryRequest {
  associationId?: string;
  clubId?: string;
  entityType?: string;
  actor?: string;
  from?: string;
  to?: string;
  before?: string;
}

export interface HistoryCaller {
  role: string;
  associationId?: string | null;
  clubId?: string | null;
}

export type ScopeCheck = { associationOk: (id: string) => Promise<boolean>; clubOk: (id: string) => Promise<boolean>; clubsOfAssociation: (id: string) => Promise<string[]> };

export type BuildResult = { ok: true; filter: Filter<Document> } | { ok: false; status: number; error: string };

export const HISTORY_ROLES = ["super-admin", "association-admin", "club-admin"] as const;

export async function buildHistoryFilter(caller: HistoryCaller, req: HistoryRequest, check: ScopeCheck): Promise<BuildResult> {
  if (!(HISTORY_ROLES as readonly string[]).includes(caller.role)) {
    return { ok: false, status: 403, error: "Only platform, association and club administrators can see the change history" };
  }
  const isSuper = caller.role === "super-admin";
  let { associationId, clubId } = req;
  if (!isSuper && !associationId && !clubId) {
    if (caller.role === "club-admin" && caller.clubId) clubId = caller.clubId;
    else if (caller.associationId) associationId = caller.associationId;
    else return { ok: false, status: 400, error: "Choose an association or club" };
  }

  const and: Filter<Document>[] = [];
  if (clubId) {
    if (!isSuper && !(await check.clubOk(clubId))) return { ok: false, status: 403, error: "That club isn't yours to view" };
    and.push({ $or: [{ "scope.clubId": clubId }, { "actorScope.clubId": clubId }] });
  } else if (associationId) {
    if (!isSuper && !(await check.associationOk(associationId))) return { ok: false, status: 403, error: "That association isn't yours to view" };
    const clubs = await check.clubsOfAssociation(associationId);
    and.push({
      $or: [
        { "scope.associationId": associationId },
        { "actorScope.associationId": associationId },
        ...(clubs.length ? [{ "scope.clubId": { $in: clubs } }, { "actorScope.clubId": { $in: clubs } }] : []),
      ],
    });
  }
  if (req.entityType) and.push({ resourceType: req.entityType });
  if (req.actor) and.push({ userEmail: { $regex: req.actor.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"), $options: "i" } });
  const range: Record<string, string> = {};
  if (req.from) range.$gte = req.from;
  if (req.to) range.$lte = `${req.to}T23:59:59.999Z`;
  if (req.before) range.$lt = req.before;
  if (Object.keys(range).length) and.push({ timestamp: range });
  return { ok: true, filter: and.length ? { $and: and } : {} };
}
