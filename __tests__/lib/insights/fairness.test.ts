import { describe, expect, it } from "vitest";
import { fairnessReport } from "@/lib/insights/fairness";

const nom = (clubId: string, status = "accepted", extra: object = {}) => ({ windowId: "w1", clubId, status, ...extra });
const base = { season: "2027", windows: [{ windowId: "w1" }], drafts: [], entries: [], contracts: [], trades: [], clubName: (id: string) => `C-${id}` };

describe("fairnessReport rep squads", () => {
  const big = [...Array.from({ length: 10 }, () => nom("a", "pending")), nom("a")];
  const r = fairnessReport({ ...base, nominations: [...big, ...Array.from({ length: 6 }, () => nom("b")), nom("b", "withdrawn"), nom("c", "accepted", { isShadow: true }), nom("c", "rejected")] });
  it("counts selected places, leaving out shadows, withdrawn and rejected", () => {
    expect(r.rep).toMatchObject({ nominated: 18, selected: 7, clubsNominating: 3, clubsSelected: 2 });
    expect(r.rep.byClub.find((c) => c.clubId === "b")).toMatchObject({ nominated: 6, selected: 6, selectionPct: 100 });
  });
  it("flags a club with many nominations and few places", () => {
    expect(r.rep.byClub.find((c) => c.clubId === "a")!.flagged).toBe(true);
    expect(r.rep.byClub.find((c) => c.clubId === "b")!.flagged).toBe(false);
  });
  it("does not flag a club with too few nominations", () => {
    const s = fairnessReport({ ...base, nominations: [nom("x", "pending"), nom("x", "pending"), ...Array.from({ length: 6 }, () => nom("y"))] });
    expect(s.rep.byClub.find((c) => c.clubId === "x")!.flagged).toBe(false);
  });
  it("ignores nominations from other windows", () => {
    expect(fairnessReport({ ...base, nominations: [{ windowId: "other", clubId: "z", status: "accepted" }] }).rep.nominated).toBe(0);
  });
});

describe("fairnessReport draft", () => {
  const r = fairnessReport({ ...base, nominations: [], drafts: [{ draftId: "d", lottery: {}, picks: [{ ownerClubId: "a", memberId: "m1" }, { ownerClubId: "a", memberId: "m2" }, { ownerClubId: "a", memberId: "m3" }, { ownerClubId: "b", memberId: "m4" }, { ownerClubId: "b", memberId: null }] }],
    entries: [{ status: "drafted" }, { status: "drafted" }, { status: "undrafted" }, { status: "declined" }],
    contracts: [{ clubId: "a", status: "active" }, { clubId: "a", status: "released" }, { clubId: "b", status: "completed" }], trades: [{ fromClubId: "a", toClubId: "b" }] });
  it("counts picks, spread and contracts per club", () => {
    expect(r.draft).toMatchObject({ drafts: 1, pool: 4, drafted: 2, undrafted: 1, declined: 1, picksMade: 4, pickSpread: 2, contractsReleased: 1, lotteries: 1 });
    expect(r.draft.byClub[0]).toMatchObject({ clubId: "a", picks: 3, signed: 2, released: 1, tradedOut: 1 });
    expect(r.draft.byClub.find((c) => c.clubId === "b")).toMatchObject({ completed: 1, tradedIn: 1 });
  });
});
