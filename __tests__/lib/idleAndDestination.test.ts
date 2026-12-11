import { describe, it, expect } from "vitest";
import { idleExpired, idleMs, homePathFromLocation, encodeActivity, lastActivityFor } from "@/lib/auth/idle";
import { idleDestination, safeHomePath } from "@/lib/auth/logoutDestination";

describe("idle time-out", () => {
  it("defaults to 30 minutes and is limited to 1-240", () => {
    expect(idleMs(undefined)).toBe(30 * 60_000);
    expect(idleMs(500)).toBe(240 * 60_000);
    expect(idleMs(0)).toBe(60_000);
  });
  it("expires only after the idle time", () => {
    const now = 1_000_000_000;
    expect(idleExpired(now - 4 * 60_000, now, 5)).toBe(false);
    expect(idleExpired(now - 5 * 60_000, now, 5)).toBe(true);
    expect(idleExpired(now - 20 * 60_000, now, 30)).toBe(false);
    expect(idleExpired(null, now, 5)).toBe(false);
  });
  it("activity from an earlier sign-in is ignored", () => {
    const raw = encodeActivity(111, 5000);
    expect(lastActivityFor(raw, 111)).toBe(5000);
    expect(lastActivityFor(raw, 222)).toBeNull();
    expect(lastActivityFor(null, 111)).toBeNull();
  });
  it("finds the club or association home from the path", () => {
    expect(homePathFromLocation("/clubs/chc/news")).toBe("/clubs/chc");
    expect(homePathFromLocation("/associations/bhl")).toBe("/associations/bhl");
    expect(homePathFromLocation("/admin/users")).toBeUndefined();
  });
});

describe("idle destination", () => {
  const apex = "http://localhost:3001";
  it("a club host returns to its own home", () => {
    expect(idleDestination({ apexOrigin: apex, tenantOrigin: "http://chc.localhost:3001" })).toBe("http://chc.localhost:3001/?reason=idle");
  });
  it("on the top-level site, returns to the club page, else the home page", () => {
    expect(idleDestination({ apexOrigin: apex, returnPath: "/clubs/chc" })).toBe("http://localhost:3001/clubs/chc?reason=idle");
    expect(idleDestination({ apexOrigin: apex })).toBe("http://localhost:3001/?reason=idle");
  });
  it("never accepts anything but a club or association page", () => {
    expect(safeHomePath("//evil.com")).toBe("/");
    expect(safeHomePath("https://evil.com/clubs/x")).toBe("/");
    expect(safeHomePath("/clubs/chc/../../admin")).toBe("/");
    expect(safeHomePath("/clubs/chc")).toBe("/clubs/chc");
  });
});

import { lastActivityFor as _laf } from "@/lib/auth/idle";
describe("lastActivityFor without an issue time", () => {
  it("is ignored, so old activity can't sign a fresh session out", () => {
    expect(_laf("0:1000", undefined)).toBeNull();
    expect(_laf("123:1000", 123)).toBe(1000);
  });
});
