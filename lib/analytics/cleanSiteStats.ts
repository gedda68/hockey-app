// lib/analytics/cleanSiteStats.ts
// One-off clean-up: before names were restricted, site statistics recorded player-profile views by name, including
// children, people of unknown age and protected members. Reports already hide those rows; this removes them from the
// database. Dry run unless told to apply.

import type { Db } from "mongodb";
import { SITE_STATS_COLLECTION } from "@/lib/analytics/siteStats";
import { namablePlayerIds } from "@/lib/analytics/namedPlayers";

export interface CleanResult { playerRows: number; toRemove: number; removed: number }

export async function cleanSiteStats(db: Db, apply: boolean): Promise<CleanResult> {
  const col = db.collection(SITE_STATS_COLLECTION);
  const rows = await col.find({ kind: "player" }, { projection: { ref: 1 } }).toArray();
  const refs = [...new Set(rows.map((r) => String(r.ref ?? "")).filter(Boolean))];
  const ok = await namablePlayerIds(db, refs);
  const bad = refs.filter((r) => !ok.has(r));
  const toRemove = rows.filter((r) => bad.includes(String(r.ref ?? ""))).length;
  let removed = 0;
  if (apply && bad.length) removed = (await col.deleteMany({ kind: "player", ref: { $in: bad } })).deletedCount ?? 0;
  return { playerRows: rows.length, toRemove, removed };
}
