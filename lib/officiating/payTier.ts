// lib/officiating/payTier.ts — which pay tier an official is paid at: the highest level they currently hold (verified
// and in date), matched to the tiers on the association's rate card. Someone with Level 2 is paid at Level 2.
import type { Db } from "mongodb";
import { findRegisterRow } from "@/lib/officiating/findRegisterRow";
import { loadLadder } from "@/lib/credentials/access";
import { isCurrent, type CredentialLike, type Ladder } from "@/lib/credentials/rules";

const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, "");

/** The highest level held now, as a level on the ladder. */
export function heldLevel(creds: CredentialLike[], ladder: Ladder, now: Date, kind: "umpire" | "technical" = "umpire") {
  let best: { key: string; label: string; rank: number } | null = null;
  for (const c of creds) {
    if (c.kind !== kind || !isCurrent(c, now)) continue;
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

export type TierSource = "slot" | "credential" | "default" | "capped";
/**
 * A tier someone set on the allocation wins, but never above what the official currently holds (verified and in date);
 * then the level they hold; then the association's default. An official whose credential has lapsed is paid at the default.
 * `slotRank` and `heldRank` are ladder ranks (0 when the tier is not a ladder level or nothing is held).
 */
export function chooseTier(o: { slotTier?: string | null; credentialTier?: string | null; defaultTier: string; slotRank?: number; heldRank?: number }): { tier: string; source: TierSource } {
  const s = o.slotTier?.trim();
  if (s) {
    if (o.slotRank !== undefined && o.heldRank !== undefined && o.slotRank > o.heldRank) {
      return { tier: o.credentialTier || o.defaultTier, source: "capped" };
    }
    return { tier: s, source: "slot" };
  }
  if (o.credentialTier) return { tier: o.credentialTier, source: "credential" };
  return { tier: o.defaultTier, source: "default" };
}

/** The ladder rank of a rate-card tier name, 0 when it is not a ladder level (e.g. "community"). */
export function tierRank(ladder: Ladder, tier: string | null | undefined): number {
  if (!tier) return 0;
  const lv = ladder.find((l) => norm(l.label) === norm(tier) || norm(l.key) === norm(tier));
  return lv?.rank ?? 0;
}

export interface Standing { tier: string | null; rank: number; ladder: Ladder }

/** For each official, the rate-card tier their verified, in-date credentials earn and the ladder rank they hold. */
export async function credentialStanding(db: Db, associationId: string, umpireIds: string[], cardTiers: string[], now = new Date(), kind: "umpire" | "technical" = "umpire"): Promise<Map<string, Standing>> {
  const out = new Map<string, Standing>();
  if (!umpireIds.length) return out;
  const ladder = await loadLadder(db, associationId, kind);
  const memberOf = new Map<string, string>();
  for (const id of umpireIds) memberOf.set(id, String(((await findRegisterRow(db, associationId, id)) as { memberId?: string } | null)?.memberId ?? id));
  const creds = (await db.collection("member_credentials").find({ memberId: { $in: [...new Set(memberOf.values())] }, kind, status: "verified" }).toArray()) as unknown as (CredentialLike & { memberId: string })[];
  for (const id of umpireIds) {
    const mine = creds.filter((c) => c.memberId === memberOf.get(id));
    const held = heldLevel(mine, ladder, now, kind);
    out.set(id, { tier: tierOnCard(held, ladder, cardTiers), rank: held?.rank ?? 0, ladder });
  }
  return out;
}

/** The rate-card tier each official has earned (null when none). */
export async function credentialTiers(db: Db, associationId: string, umpireIds: string[], cardTiers: string[], now = new Date()): Promise<Map<string, string | null>> {
  return new Map([...(await credentialStanding(db, associationId, umpireIds, cardTiers, now))].map(([id, s]) => [id, s.tier]));
}

/** The tier each official is paid at for this association: the allocation's tier capped by what they hold, else what they hold, else the default. */
export async function resolveTiers(db: Db, associationId: string, people: { umpireId: string; slotTier?: string | null }[], cardTiers: string[], defaultTier: string, now = new Date(), kind: "umpire" | "technical" = "umpire"): Promise<Map<string, { tier: string; source: TierSource }>> {
  const standing = await credentialStanding(db, associationId, [...new Set(people.map((p) => p.umpireId))], cardTiers, now, kind);
  const out = new Map<string, { tier: string; source: TierSource }>();
  for (const p of people) {
    const st = standing.get(p.umpireId);
    out.set(p.umpireId, chooseTier({ slotTier: p.slotTier, credentialTier: st?.tier ?? null, defaultTier, slotRank: st ? tierRank(st.ladder, p.slotTier) : undefined, heldRank: st?.rank }));
  }
  return out;
}
