// lib/officiating/suitabilityFacts.ts — loads what evaluateSuitability needs for one slot.
import type { Db } from "mongodb";
import { suspensionsInForce } from "@/lib/suspensions/store";
import { loadLadder } from "@/lib/credentials/access";
import { highestRank, type CredentialLike } from "@/lib/credentials/rules";
import { evaluateSuitability, resolveRequirement, type RequirementRule, type SlotContext } from "@/lib/officiating/suitability";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function suitabilityForSlot(db: Db, associationId: string, umpireId: string, ctx: SlotContext, now = new Date(), matchDay: Date = now) {
  const reg = (await db.collection("association_official_register").findOne({ associationId, isActive: { $ne: false }, $or: [{ memberId: umpireId }, { umpireNumber: umpireId }] })) as Doc | null;
  const memberId = String(reg?.memberId ?? umpireId);
  const [ladder, reqDoc, creds, member] = await Promise.all([
    loadLadder(db, associationId, "umpire"),
    db.collection("officiating_requirements").findOne({ associationId }),
    db.collection("member_credentials").find({ memberId, kind: "umpire" }).toArray(),
    db.collection("members").findOne({ memberId }),
  ]);
  const suspended = (await suspensionsInForce(db, [memberId], "officiating", matchDay)).has(memberId);
  const { minRank, rule } = resolveRequirement((reqDoc?.rules ?? []) as RequirementRule[], ctx, ladder);
  const requiredLabel = rule ? ladder.find((l) => l.key === rule.minLevelKey)?.label : undefined;
  return { ...evaluateSuitability({ minRank, requiredLabel, credentials: creds as unknown as CredentialLike[], member: member as Doc | null, suspended, now }), minRank, requiredLabel, heldRank: highestRank(creds as unknown as CredentialLike[], "umpire", now) };
}
