// lib/officiating/payTier.ts — which pay tier an official is paid at: the highest level they currently hold (verified
// and in date), matched to the tiers on the association's rate card. Someone with Level 2 is paid at Level 2.
import type { Db } from "mongodb";
import { findRegisterRow } from "@/lib/officiating/findRegisterRow";
import { loadLadder } from "@/lib/credentials/access";
import { isCurrent, type CredentialLike, type Ladder } from "@/lib/credentials/rules";

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** The highest level held now, as a level on the ladder. */
export function heldLevel(creds: CredentialLike[], ladder: Ladder, now: Date) {
  let best: { key: string; label: string; rank: number } | null = null;
  for (const c of creds) {
    if (c.kind !== "umpire" || !isCurrent(c, now)) continue;
    const l = ladder.find((x) => x.key === c.levelKey);
    const rank = l?.rank ?? c.levelRank ?? 0;
    if (rank > (best?.rank ?? 0)) best = { key: c.levelKey ?? "", label: l?.label ?? c.levelKey ?? "", rank };
  }
  return best;
}

/**
 * The rate-card tier for a held level: the tier named for that level; if the card has none, the best tier named for a
 * level they hold or below (never above). Returns the tier exactly as written on the card, or null.
 */
export function tierOnCard(held: { key: string; label: string; rank: number } | null, ladder: Ladder, cardTiers: string[]): string | null {
  if (!held) return null;
  const exact = cardTiers.find((t) => norm(t) === norm(held.label) || norm(t) === norm(held.key));
  if (exact) return exact;
  let pick: { tier: string; rank: number } | null = null;
  for (const t of cardTiers) {
    const lv = ladder.find((l) => norm(l.label) === norm(t) || norm(l.key) === norm(t));
    if (lv && lv.rank <= held.rank && lv.rank > (pick?.rank ?? 0)) pick = { tier: t, rank: lv.rank };
  }
  return pick?.tier ?? null;
}

export type TierSource = "slot" | "credential" | "default";
/** A tier someone set on the allocation wins; then the level they hold; then the association's default. */
export function chooseTier(o: { slotTier?: string | null; credentialTier?: string | null; defaultTier: string }): { tier: string; source: TierSource } {
  const s = o.slotTier?.trim();
  if (s) return { tier: s, source: "slot" };
  if (o.credentialTier) return { tier: o.credentialTier, source: "credential" };
  return { tier: o.defaultTier, source: "default" };
}

/** For each official, the rate-card tier their verified credentials earn (null when none). One round of queries. */
export async function credentialTiers(db: Db, associationId: string, umpireIds: string[], cardTiers: string[], now = new Date()): Promise<Map<string, string | null>> {
  const out = new Map<string, string | null>();
  if (!umpireIds.length) return out;
  const ladder = await loadLadder(db, associationId, "umpire");
  const memberOf = new Map<string, string>();
  for (const id of umpireIds) memberOf.set(id, String(((await findRegisterRow(db, associationId, id)) as { memberId?: string } | null)?.memberId ?? id));
  const creds = (await db.collection("member_credentials").find({ memberId: { $in: [...new Set(memberOf.values())] }, kind: "umpire", status: "verified" }).toArray()) as unknown as (CredentialLike & { memberId: string })[];
  for (const id of umpireIds) {
    const mine = creds.filter((c) => c.memberId === memberOf.get(id));
    out.set(id, tierOnCard(heldLevel(mine, ladder, now), ladder, cardTiers));
  }
  return out;
}
