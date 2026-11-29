import { describe, it, expect, vi, afterEach } from "vitest";
import { pickNominationWindow, windowCoversClub } from "@/lib/nominations/windowLookup";
import type { NominationWindow } from "@/types/nominations";

const win = (over: Partial<NominationWindow>): NominationWindow => ({
  windowId: "w1", category: "rep-team", status: "open", scopeType: "association", scopeId: "assoc-1",
  openDate: "2027-01-01", closeDate: "2027-12-31", ageGroup: "U16", seasonYear: "2027", ...over,
}) as NominationWindow;
const club = { id: "club-a", slug: "club-a-slug", parentAssociationId: "assoc-1" };

describe("windowCoversClub", () => {
  it("covers the club's own association and club windows only", () => {
    expect(windowCoversClub({ scopeType: "association", scopeId: "assoc-1" }, club)).toBe(true);
    expect(windowCoversClub({ scopeType: "association", scopeId: "assoc-2" }, club)).toBe(false);
    expect(windowCoversClub({ scopeType: "club", scopeId: "club-a" }, club)).toBe(true);
    expect(windowCoversClub({ scopeType: "club", scopeId: "club-b" }, club)).toBe(false);
  });
});

describe("pickNominationWindow", () => {
  afterEach(() => vi.useRealTimers());
  it("returns the open window that covers the club", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2027-06-01T00:00:00Z"));
    const r = pickNominationWindow([win({ windowId: "other", scopeId: "assoc-2" }), win({})], club, "U16", "2027");
    expect(r.ok && r.window.windowId).toBe("w1");
  });
  it("says none when no window covers the club", () => {
    const r = pickNominationWindow([win({ scopeId: "assoc-2" })], club, "U16", "2027");
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.reason).toBe("none");
  });
  it("says closed when the window exists but is not open", () => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2028-03-01T00:00:00Z"));
    const r = pickNominationWindow([win({})], club, "U16", "2027");
    if (r.ok) throw new Error("expected not ok");
    expect(r.reason).toBe("closed");
  });
  it("ignores non rep-team windows", () => {
    expect(pickNominationWindow([win({ category: "club-position" })], club, "U16", "2027").ok).toBe(false);
  });
});
