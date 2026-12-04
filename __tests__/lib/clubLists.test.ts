import { describe, expect, it } from "vitest";
import { BUILT_IN, LIST_KEYS, effectiveLists, validItems } from "@/lib/registration/clubLists";

describe("validItems", () => {
  it("trims, drops blanks, keeps ids and makes ids for new rows", () => {
    const r = validItems([{ id: "sal-mr", name: " Mr ", isActive: true }, { name: "  " }, { name: "Dr Who", isActive: false }, { name: "Dr  Who 2" }]);
    expect(r).toEqual({ ok: true, value: [{ id: "sal-mr", name: "Mr", isActive: true }, { id: "dr-who", name: "Dr Who", isActive: false }, { id: "dr-who-2", name: "Dr Who 2", isActive: true }] });
  });
  it("refuses duplicates, long names and non-arrays", () => {
    expect(validItems([{ name: "A" }, { name: "a" }]).ok).toBe(false);
    expect(validItems([{ name: "x".repeat(61) }]).ok).toBe(false);
    expect(validItems("nope").ok).toBe(false);
  });
});

describe("effectiveLists", () => {
  const db = (own: unknown[]) => ({ collection: (n: string) => ({ find: () => ({ toArray: async () => (n === "club_option_lists" ? own : []), sort: () => ({ limit: () => ({ toArray: async () => [] }) }), limit: () => ({ toArray: async () => [] }) }) }) }) as never;
  it("gives a club the platform list until it customises one, then exactly its own", async () => {
    const plain = await effectiveLists(db([]), "chc");
    expect(plain.map((l) => l.key)).toEqual(LIST_KEYS);
    expect(plain.find((l) => l.key === "state")).toMatchObject({ custom: false, items: BUILT_IN.state });
    const mine = await effectiveLists(db([{ clubId: "chc", key: "state", items: [{ id: "QLD", name: "Queensland", isActive: true }] }]), "chc");
    expect(mine.find((l) => l.key === "state")).toMatchObject({ custom: true, items: [{ id: "QLD", name: "Queensland", isActive: true }] });
    expect(mine.find((l) => l.key === "gender")?.custom).toBe(false);
  });
});

describe("platform lists in the database", () => {
  it("won't let the app's own statuses be removed or switched off, but allows renaming", () => {
    const all = [{ id: "Active", name: "Current", isActive: true }, { id: "Inactive", name: "Inactive", isActive: true }, { id: "Suspended", name: "Suspended", isActive: true }];
    expect(validItems(all, "membershipStatus").ok).toBe(true);
    expect(validItems(all.slice(1), "membershipStatus").ok).toBe(false);
    expect(validItems([{ ...all[0], isActive: false }, ...all.slice(1)], "membershipStatus").ok).toBe(false);
    expect(validItems([{ name: "Anything" }], "gender").ok).toBe(true);
  });

  it("uses the stored platform list over the built-in one, and marks locked statuses", async () => {
    const { platformLists, clearPlatformListCache } = await import("@/lib/registration/clubLists");
    clearPlatformListCache();
    const stored = [{ clubId: "platform", key: "state", items: [{ id: "QLD", name: "Queensland only", isActive: true }] }];
    const db = { collection: (n: string) => ({ find: (f?: { clubId?: string }) => ({ toArray: async () => (n === "club_option_lists" && f?.clubId === "platform" ? stored : []), sort: () => ({ limit: () => ({ toArray: async () => [] }) }), limit: () => ({ toArray: async () => [] }) }) }) } as never;
    const p = await platformLists(db);
    expect(p.state).toEqual([{ id: "QLD", name: "Queensland only", isActive: true }]);
    expect(p.membershipStatus.find((i) => i.id === "Active")?.locked).toBe(true);
    clearPlatformListCache();
  });
});

describe("descriptions", () => {
  it("keeps a trimmed description and drops empty ones", () => {
    const r = validItems([{ name: "Player", description: "  Plays   in a team " }, { name: "Coach", description: "  " }]);
    expect(r).toEqual({ ok: true, value: [{ id: "player", name: "Player", isActive: true, description: "Plays in a team" }, { id: "coach", name: "Coach", isActive: true }] });
  });
});
