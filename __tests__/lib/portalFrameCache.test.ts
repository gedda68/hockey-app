import { beforeEach, describe, expect, it, vi } from "vitest";

const calls = { clubs: 0, fail: false };
vi.mock("@/lib/mongodb", () => ({ default: Promise.resolve({ db: () => ({ collection: () => ({ find: () => ({ sort: () => ({ toArray: async () => [], limit: () => ({ toArray: async () => [] }) }), limit: () => ({ toArray: async () => [] }), toArray: async () => [] }) }) }) }) }));
vi.mock("@/lib/dbName", () => ({ dbName: () => "t" }));
vi.mock("@/lib/data/matches", () => ({ getUpcomingMatches: async () => [] }));
vi.mock("@/lib/data/publicNews", () => ({ getPublicNewsItems: async () => [] }));
vi.mock("@/lib/events/visibility", () => ({ associationChain: async (_d: unknown, id: string) => [id], associationEventConditions: () => [] }));
vi.mock("@/lib/public/clubSite", () => ({ queryEvents: async () => [] }));
vi.mock("@/lib/public/publicLeagues", () => ({ listPublicLeagues: async () => [] }));
vi.mock("@/lib/public/publicClubs", () => ({ listPublicClubsByAssociation: async () => { calls.clubs++; if (calls.fail) throw new Error("db down"); return []; } }));

import { invalidatePortalFrames, loadPortalFrameData } from "@/lib/public/portalFrame";
const tenant = { id: "bha" } as never;

describe("portal frame cache", () => {
  beforeEach(() => { calls.clubs = 0; calls.fail = false; invalidatePortalFrames(); vi.spyOn(console, "error").mockImplementation(() => undefined); });

  it("loads once and then serves the kept frame", async () => {
    await loadPortalFrameData(tenant); await loadPortalFrameData(tenant);
    expect(calls.clubs).toBe(1);
  });
  it("keeps a separate frame for each association", async () => {
    await loadPortalFrameData(tenant); await loadPortalFrameData({ id: "gha" } as never);
    expect(calls.clubs).toBe(2);
  });
  it("never keeps a frame that is missing a part because something failed", async () => {
    calls.fail = true;
    const d = await loadPortalFrameData(tenant);
    expect(d.clubs).toEqual([]);
    calls.fail = false;
    await loadPortalFrameData(tenant);
    expect(calls.clubs).toBe(2);
  });
  it("reloads after a club or association changes", async () => {
    await loadPortalFrameData(tenant);
    invalidatePortalFrames();
    await loadPortalFrameData(tenant);
    expect(calls.clubs).toBe(2);
  });
});
