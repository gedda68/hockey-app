import { describe, expect, it, vi } from "vitest";
import type { Db } from "mongodb";
import { findLock, isLocked, LockSettings, lockedMessage, lockStatus, seasonLockedResponse, type SeasonLock } from "@/lib/season/lock";

const lock = (over: Partial<SeasonLock> = {}): SeasonLock => ({ lockId: "l", scopeType: "association", scopeId: "bha", season: "2026", areas: ["results"], state: "open", ...over });

describe("year-end lock", () => {
  it("is open unless someone sets it up", () => {
    expect(isLocked(null, "results", "2026-12-01")).toBe(false);
    expect(isLocked(lock(), "results", "2026-12-01")).toBe(false);
    expect(lockStatus(null, "2026-12-01")).toBe("open");
  });
  it("closes by hand, or when the chosen date arrives", () => {
    expect(isLocked(lock({ state: "locked" }), "results", "2026-12-01")).toBe(true);
    const timed = lock({ closeOn: "2026-10-31" });
    expect(isLocked(timed, "results", "2026-10-30")).toBe(false);
    expect(isLocked(timed, "results", "2026-10-31")).toBe(true);
    expect(lockStatus(timed, "2026-10-30")).toBe("scheduled");
    expect(lockStatus(timed, "2026-11-01")).toBe("closed");
  });
  it("only closes the parts chosen", () => {
    const l = lock({ state: "locked", areas: ["results"] });
    expect(isLocked(l, "results", "2026-12-01")).toBe(true);
    expect(isLocked(l, "registrations", "2026-12-01")).toBe(false);
    expect(isLocked(l, "fees", "2026-12-01")).toBe(false);
  });
  it("a reopened season (no date, open) is not closed", () => {
    expect(isLocked(lock({ state: "open", closeOn: null }), "results", "2030-01-01")).toBe(false);
  });
  it("validates what an administrator sets", () => {
    expect(LockSettings.safeParse({ season: "2026", areas: [] }).success).toBe(false);
    expect(LockSettings.safeParse({ season: "26", areas: ["results"] }).success).toBe(false);
    expect(LockSettings.safeParse({ season: "2026", areas: ["results"], closeOn: "2026-10-31" }).success).toBe(true);
  });
  it("finds the lock of any organisation asked about, and refuses with 423", async () => {
    const doc = lock({ scopeType: "association", scopeId: "bha", state: "locked", areas: ["registrations"] });
    const db = { collection: () => ({ find: () => ({ limit: () => ({ toArray: async () => [doc] }) }) }) } as unknown as Db;
    const hit = await findLock(db, [{ type: "club", id: "chc" }, { type: "association", id: "bha", name: "BHA" }], 2026, "registrations");
    expect(hit?.org.id).toBe("bha");
    const res = await seasonLockedResponse(db, [{ type: "association", id: "bha", name: "BHA" }], "2026", "registrations");
    expect(res?.status).toBe(423);
    expect((await res!.json()).error).toBe(lockedMessage("BHA", "registrations", "2026"));
    expect(await seasonLockedResponse(db, [{ type: "association", id: "bha" }], "2026", "results")).toBeNull();
    expect(await seasonLockedResponse(db, [{ type: "association", id: "bha" }], undefined, "registrations")).toBeNull();
  });
  it("a failed lookup never blocks a write", async () => {
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const db = { collection: () => { throw new Error("db down"); } } as unknown as Db;
    expect(await seasonLockedResponse(db, [{ type: "club", id: "c" }], "2026", "fees")).toBeNull();
    spy.mockRestore();
  });
});
