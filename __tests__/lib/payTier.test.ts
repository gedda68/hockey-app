import { describe, expect, it } from "vitest";
import { DEFAULT_LADDER, type CredentialLike } from "@/lib/credentials/rules";
import { chooseTier, heldLevel, tierOnCard } from "@/lib/officiating/payTier";

const now = new Date("2026-06-01T00:00:00Z");
const cred = (levelKey: string, extra: Partial<CredentialLike> = {}): CredentialLike => ({ kind: "umpire", status: "verified", levelKey, ...extra });

describe("heldLevel", () => {
  it("is the highest level that is verified and in date", () => {
    expect(heldLevel([cred("level-1"), cred("level-2")], DEFAULT_LADDER, now)?.label).toBe("Level 2");
    expect(heldLevel([cred("level-1"), cred("level-3", { expiresOn: "2026-01-01" })], DEFAULT_LADDER, now)?.label).toBe("Level 1");
    expect(heldLevel([cred("level-2", { status: "pending" })], DEFAULT_LADDER, now)).toBeNull();
    expect(heldLevel([], DEFAULT_LADDER, now)).toBeNull();
  });
});

describe("tierOnCard", () => {
  const L2 = heldLevel([cred("level-2")], DEFAULT_LADDER, now);
  it("matches the tier named for the level, however it is spelled", () => {
    expect(tierOnCard(L2, DEFAULT_LADDER, ["community", "Level 1", "LEVEL 2"])).toBe("LEVEL 2");
    expect(tierOnCard(L2, DEFAULT_LADDER, ["level-2"])).toBe("level-2");
  });
  it("uses the best tier at or below their level, never above", () => {
    expect(tierOnCard(L2, DEFAULT_LADDER, ["Club", "Level 1", "Level 3"])).toBe("Level 1");
    expect(tierOnCard(L2, DEFAULT_LADDER, ["Level 3", "National"])).toBeNull();
  });
  it("gives nothing without a held level", () => { expect(tierOnCard(null, DEFAULT_LADDER, ["Level 1"])).toBeNull(); });
});

describe("chooseTier", () => {
  it("prefers what was set on the allocation, then the credential, then the default", () => {
    expect(chooseTier({ slotTier: "Level 3", credentialTier: "Level 1", defaultTier: "community" })).toEqual({ tier: "Level 3", source: "slot" });
    expect(chooseTier({ slotTier: " ", credentialTier: "Level 1", defaultTier: "community" })).toEqual({ tier: "Level 1", source: "credential" });
    expect(chooseTier({ credentialTier: null, defaultTier: "community" })).toEqual({ tier: "community", source: "default" });
  });
});

describe("chooseTier never pays above what is held", () => {
  it("caps an allocation tier above the held rank, to the held tier or else the default", () => {
    expect(chooseTier({ slotTier: "Level 3", credentialTier: "Level 1", defaultTier: "community", slotRank: 3, heldRank: 1 })).toEqual({ tier: "Level 1", source: "capped" });
    expect(chooseTier({ slotTier: "Level 3", credentialTier: null, defaultTier: "community", slotRank: 3, heldRank: 0 })).toEqual({ tier: "community", source: "capped" });
  });
  it("keeps an allocation tier at or below the held rank, or one that is not on the ladder", () => {
    expect(chooseTier({ slotTier: "Level 2", credentialTier: "Level 2", defaultTier: "community", slotRank: 2, heldRank: 2 })).toEqual({ tier: "Level 2", source: "slot" });
    expect(chooseTier({ slotTier: "community", credentialTier: null, defaultTier: "community", slotRank: 0, heldRank: 0 })).toEqual({ tier: "community", source: "slot" });
  });
});

