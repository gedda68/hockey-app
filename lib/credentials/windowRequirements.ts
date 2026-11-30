// lib/credentials/windowRequirements.ts — turns what an administrator types on a window into stored requirements.
import type { Db } from "mongodb";
import { loadLadder } from "@/lib/credentials/access";
import { SAFETY_SCHEMES } from "@/lib/credentials/rules";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

/** The association whose coach ladder applies: the window's own, or the club's parent association. */
export async function associationFor(db: Db, scopeType: string, scopeId: string): Promise<string> {
  if (scopeType === "association") return scopeId;
  const club = await db.collection("clubs").findOne({ $or: [{ id: scopeId }, { slug: scopeId }] });
  return String(club?.parentAssociationId ?? "");
}

export async function resolveRequirements(
  db: Db, scopeType: string, scopeId: string, input: { requiredAccreditation?: { minLevelKey?: string } | null; requiredSafety?: string[] | null },
): Promise<{ ok: true; set: Doc; unset: string[] } | { ok: false; error: string }> {
  const set: Doc = {};
  const unset: string[] = [];
  if (input.requiredAccreditation !== undefined) {
    const key = input.requiredAccreditation?.minLevelKey;
    if (!key) unset.push("requiredAccreditation");
    else {
      const ladder = await loadLadder(db, await associationFor(db, scopeType, scopeId), "coach");
      const level = ladder.find((l) => l.key === key);
      if (!level) return { ok: false, error: `"${key}" is not a level on the coach accreditation ladder` };
      set.requiredAccreditation = { minLevelKey: level.key, minRank: level.rank, label: level.label };
    }
  }
  if (input.requiredSafety !== undefined) {
    const keys = (input.requiredSafety ?? []).map(String);
    const bad = keys.find((k) => !SAFETY_SCHEMES.some((s) => s.key === k));
    if (bad) return { ok: false, error: `"${bad}" is not a safety requirement` };
    if (keys.length) set.requiredSafety = keys; else unset.push("requiredSafety");
  }
  return { ok: true, set, unset };
}
