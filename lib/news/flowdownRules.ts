// Rules for news that flows down from an association to the clubs and associations beneath it.
//
// Each association chooses what of its own news flows down:
//   "all"    — every article it publishes (the default, and how it has always worked)
//   "marked" — only articles left ticked "Also show on the sites below" (ticked by default; an older article counts as ticked)
//   "off"    — none; its news appears on its own site only
// Clubs and associations below it can't change this. Their own news is never affected.

import type { Db, Filter } from "mongodb";

export type FlowdownMode = "all" | "marked" | "off";
export const FLOWDOWN_MODES: FlowdownMode[] = ["all", "marked", "off"];
export const DEFAULT_FLOWDOWN: FlowdownMode = "all";

export const normaliseMode = (raw: unknown): FlowdownMode => (FLOWDOWN_MODES.includes(raw as FlowdownMode) ? (raw as FlowdownMode) : DEFAULT_FLOWDOWN);

/** The extra Mongo condition on an association's news for it to flow down, or null when none may flow down. */
export function flowdownCondition(mode: FlowdownMode): Filter<Record<string, unknown>> | null {
  if (mode === "off") return null;
  if (mode === "marked") return { flowDown: { $ne: false } };
  return {};
}

/** The association's own news filter narrowed by its flow-down setting; null when none flows down. */
export function narrowForFlowdown(base: Filter<Record<string, unknown>>, mode: FlowdownMode): Filter<Record<string, unknown>> | null {
  const extra = flowdownCondition(mode);
  if (!extra) return null;
  return Object.keys(extra).length ? { $and: [base, extra] } : base;
}

export async function loadFlowdownModes(db: Db, associationIds: string[]): Promise<Map<string, FlowdownMode>> {
  const ids = [...new Set(associationIds.filter(Boolean))];
  const out = new Map<string, FlowdownMode>(ids.map((id) => [id, DEFAULT_FLOWDOWN]));
  if (!ids.length) return out;
  const rows = await db.collection("associations").find({ associationId: { $in: ids } }, { projection: { associationId: 1, newsFlowdown: 1 } }).toArray();
  for (const r of rows) out.set(String(r.associationId), normaliseMode((r.newsFlowdown as { mode?: unknown } | undefined)?.mode));
  return out;
}
