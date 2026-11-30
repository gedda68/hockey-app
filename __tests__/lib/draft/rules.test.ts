import { describe, expect, it } from "vitest";
import {
  applyTrade, buildOrder, buildPicks, cleanSettings, familyClubs, mayEnter, nextOffer, onTheClock, panelScore, rankEntries,
  recordSeasonPlayed, releaseContract, worstFirstClubs, arrivalStatus, underAge, seasonsLeft, topTwoEligibility, validatePick, validateTrade, windowFor, windowState, ageOn, declineOpen,
  type Contract, type EligibilityInput,
} from "@/lib/draft/rules";

describe("window", () => {
  it("opens after the season ends and closes 8 weeks before the next one", () => {
    const { window } = windowFor("2026-09-20", "2027-03-01");
    expect(window).toEqual({ opens: "2026-09-21", closes: "2027-01-04", draftDate: "2027-01-04" });
  });
  it("has no window when the gap is too short", () => {
    expect(windowFor("2026-09-20", "2026-10-30").window).toBeNull();
  });
  it("reports before / open / closed", () => {
    const w = windowFor("2026-09-20", "2027-03-01").window!;
    expect(windowState("2026-09-20", w)).toBe("before");
    expect(windowState("2026-09-21", w)).toBe("open");
    expect(windowState("2027-01-04", w)).toBe("open");
    expect(windowState("2027-01-05", w)).toBe("closed");
  });
});

const base: EligibilityInput = { tier: 1, tiersCovered: 2, clubId: "A", arrival: "new" };

describe("who must be drafted", () => {
  it("leaves lower divisions alone", () => expect(topTwoEligibility({ ...base, tier: 3 }).ok).toBe(true));
  it("stops a new player from the top two divisions", () => {
    const r = topTwoEligibility(base);
    expect(r.ok).toBe(false); expect(r.code).toBe("MUST_DRAFT");
    expect(topTwoEligibility({ ...base, tier: 2 }).ok).toBe(false);
  });
  it("lets established players move up", () => expect(topTwoEligibility({ ...base, arrival: "established" }).ok).toBe(true));
  it("a player in the pool can't be placed until picked", () => expect(topTwoEligibility({ ...base, enteredDraft: true }).code).toBe("ENTERED_NOT_DRAFTED"));
  it("a drafted player plays for the club that picked them only", () => {
    expect(topTwoEligibility({ ...base, draftedClubId: "A" }).ok).toBe(true);
    expect(topTwoEligibility({ ...base, draftedClubId: "B" }).code).toBe("DRAFTED_ELSEWHERE");
  });
  it("a contract holds to its club even for an established player", () => {
    expect(topTwoEligibility({ ...base, arrival: "established", activeContractClubId: "B" }).code).toBe("CONTRACTED_ELSEWHERE");
    expect(topTwoEligibility({ ...base, activeContractClubId: "A" }).ok).toBe(true);
  });
  it("family at a club exempt the player to that club only", () => {
    expect(topTwoEligibility({ ...base, familyClubIds: ["A"] }).ok).toBe(true);
    expect(topTwoEligibility({ ...base, clubId: "B", familyClubIds: ["A"] }).ok).toBe(false);
  });
  it("hardship exemptions can be for one club or any", () => {
    expect(topTwoEligibility({ ...base, exemptClubIds: ["A"] }).ok).toBe(true);
    expect(topTwoEligibility({ ...base, exemptClubIds: "any" }).ok).toBe(true);
    expect(topTwoEligibility({ ...base, clubId: "B", exemptClubIds: ["A"] }).ok).toBe(false);
  });
  it("a player who declined sits out", () => expect(topTwoEligibility({ ...base, arrival: "established", declinedThisSeason: true }).code).toBe("SAT_OUT"));
  it("family clubs come from parents, children and siblings", () => {
    expect(familyClubs([
      { memberId: "p", relation: "parent", clubId: "A", playsTopTwo: true },
      { memberId: "s", relation: "sibling", clubId: "B", playsTopTwo: false },
      { memberId: "x", relation: "child", clubId: null, playsTopTwo: false },
    ]).sort()).toEqual(["A", "B"]);
  });
});

describe("contracts", () => {
  const c: Contract = { contractId: "c1", memberId: "m", clubId: "A", associationId: "as", seasonsRequired: 3, seasonsPlayed: [], status: "active", startedSeason: "2027" };
  it("counts seasons actually played, once each", () => {
    let x = recordSeasonPlayed(c, "2027");
    x = recordSeasonPlayed(x, "2027");
    expect(x.seasonsPlayed).toEqual(["2027"]);
    expect(seasonsLeft(x)).toBe(2);
  });
  it("holds across a gap and completes on the third played season", () => {
    let x = recordSeasonPlayed(c, "2027");
    x = recordSeasonPlayed(x, "2029"); // away in 2028
    expect(x.status).toBe("active");
    x = recordSeasonPlayed(x, "2030");
    expect(x.status).toBe("completed");
  });
  it("release sends the player back to the draft", () => {
    expect(releaseContract(c)).toEqual({ contract: { ...c, status: "released" }, reenters: true });
    expect(releaseContract({ ...c, status: "completed" }).reenters).toBe(false);
  });
  it("a released contract no longer counts seasons", () => expect(recordSeasonPlayed({ ...c, status: "released" }, "2027").seasonsPlayed).toEqual([]));
});

describe("ranking", () => {
  const s = (scorerId: string, skill: number, history = skill, other = skill, scorerClubIds: string[] = []) => ({ scorerId, skill, history, other, scorerClubIds });
  it("needs two independent scorers", () => {
    expect(panelScore([s("a", 8)])).toBeNull();
    expect(panelScore([s("a", 8), s("b", 6)])).toBe(7);
  });
  it("ignores scorers from the player's last club and relatives", () => {
    expect(panelScore([s("a", 10, 10, 10, ["X"]), s("b", 6), s("c", 8)], ["X"])).toBe(7);
    expect(panelScore([s("a", 10), s("b", 6), s("c", 8)], [], ["a"])).toBe(7);
    expect(panelScore([s("a", 10, 10, 10, ["X"]), s("b", 6)], ["X"])).toBeNull();
  });
  it("weights skill most", () => expect(panelScore([s("a", 10, 0, 0), s("b", 10, 0, 0)])).toBe(6));
  it("ranks everyone 1 to N: scored first, unscored after, ties by entry time", () => {
    const r = rankEntries([
      { memberId: "c", score: null, enteredAt: "2026-10-01" },
      { memberId: "b", score: 7, enteredAt: "2026-10-03" },
      { memberId: "a", score: 7, enteredAt: "2026-10-02" },
      { memberId: "d", score: 9, enteredAt: "2026-10-09" },
    ]);
    expect(r.map((x) => `${x.memberId}:${x.rank}`)).toEqual(["d:1", "a:2", "b:3", "c:4"]);
  });
  it("ranks within the division each player nominated for", () => {
    const r = rankEntries([
      { memberId: "a", score: 5, enteredAt: "1", tier: 2 },
      { memberId: "b", score: 9, enteredAt: "2", tier: 1 },
      { memberId: "c", score: 8, enteredAt: "3", tier: 2 },
      { memberId: "d", score: null, enteredAt: "4", tier: 1 },
    ]);
    const by = Object.fromEntries(r.map((x) => [x.memberId, x.rank]));
    expect(by).toEqual({ b: 1, d: 2, c: 1, a: 2 });
    expect(r.length).toBe(4);
  });
});

describe("order and lottery", () => {
  const worst = ["L", "K", "J", "I", "H", "G"];
  const s = cleanSettings({ lotteryClubs: 4, lotteryPicks: 2, lotteryWeights: [40, 30, 20, 10] });
  it("is repeatable from its seed", () => {
    expect(buildOrder(worst, s, 7)).toEqual(buildOrder(worst, s, 7));
  });
  it("keeps every club once, draws only from the bottom, and the rest follow in reverse ladder", () => {
    for (let seed = 1; seed < 200; seed++) {
      const r = buildOrder(worst, s, seed);
      expect([...r.order].sort()).toEqual([...worst].sort());
      expect(["L", "K", "J", "I"]).toContain(r.order[0]);
      expect(["L", "K", "J", "I"]).toContain(r.order[1]);
      expect(r.order.slice(2).filter((c) => ["L", "K", "J", "I"].includes(c))).toEqual(["L", "K", "J", "I"].filter((c) => !r.order.slice(0, 2).includes(c)));
      expect(r.order.slice(4)).toEqual(["H", "G"]);
    }
  });
  it("gives the worst club the best chance of the first pick", () => {
    const wins: Record<string, number> = {};
    for (let seed = 1; seed <= 2000; seed++) { const f = buildOrder(worst, s, seed).order[0]; wins[f] = (wins[f] ?? 0) + 1; }
    expect(wins.L).toBeGreaterThan(wins.K); expect(wins.K).toBeGreaterThan(wins.J); expect(wins.J).toBeGreaterThan(wins.I);
    expect(wins.L).toBeLessThan(2000);
  });
  it("skips the lottery with no lottery clubs", () => {
    const r = buildOrder(worst, cleanSettings({ lotteryClubs: 0 }), 1);
    expect(r.order).toEqual(worst); expect(r.lottery).toBeNull();
  });
  it("builds the picks for each round", () => {
    const p = buildPicks(["A", "B"], 2);
    expect(p.map((x) => `${x.pickNo}:${x.round}:${x.ownerClubId}`)).toEqual(["1:1:A", "2:1:B", "3:2:A", "4:2:B"]);
  });
});

describe("picks and clock", () => {
  it("is on the lowest open pick and passed picks come back last", () => {
    let p = buildPicks(["A", "B", "C"], 1);
    expect(onTheClock(p)?.pickNo).toBe(1);
    p = p.map((x) => (x.pickNo === 1 ? { ...x, passed: true } : x));
    expect(onTheClock(p)?.pickNo).toBe(2);
    p = p.map((x) => (x.pickNo > 1 ? { ...x, memberId: "m" + x.pickNo } : x));
    expect(onTheClock(p)?.pickNo).toBe(1);
  });
  it("checks the pick, owner and cap", () => {
    const p = buildPicks(["A", "B"], 1);
    expect(validatePick(p, 1, "A", 3)).toBeNull();
    expect(validatePick(p, 2, "B", 3)).toMatch(/on the clock/);
    expect(validatePick(p, 1, "B", 3)).toMatch(/another club/);
    const capped = buildPicks(["A"], 3).map((x, i) => (i < 2 ? { ...x, memberId: "m" + i } : x));
    expect(validatePick(capped, 3, "A", 2)).toMatch(/at most 2/);
  });
});

describe("trades", () => {
  const picks = buildPicks(["A", "B", "C"], 1);
  const t = { fromClubId: "A", toClubId: "B", fromGives: [1], toGives: [2] };
  it("swaps picks", () => {
    expect(validateTrade(t, picks, "before")).toBeNull();
    const after = applyTrade(picks, t);
    expect(after.find((p) => p.pickNo === 1)?.ownerClubId).toBe("B");
    expect(after.find((p) => p.pickNo === 2)?.ownerClubId).toBe("A");
    expect(after.find((p) => p.pickNo === 1)?.originalClubId).toBe("A");
  });
  it("refuses bad trades", () => {
    expect(validateTrade(t, picks, "live")).toMatch(/close/);
    expect(validateTrade({ ...t, toClubId: "A" }, picks, "before")).toMatch(/itself/);
    expect(validateTrade({ ...t, fromGives: [3] }, picks, "before")).toMatch(/isn't held/);
    expect(validateTrade({ ...t, fromGives: [9] }, picks, "before")).toMatch(/doesn't exist/);
    expect(validateTrade({ ...t, fromGives: [], toGives: [] }, picks, "before")).toMatch(/at least one/);
    expect(validateTrade(t, picks.map((p) => (p.pickNo === 1 ? { ...p, memberId: "m" } : p)), "before")).toMatch(/used/);
  });
});

describe("entry, late arrivals, decline", () => {
  it("under-18s are entered by a guardian", () => {
    expect(mayEnter({ isSelf: true, isGuardian: false, isAdmin: false }, 16)).toMatch(/parent or guardian/);
    expect(mayEnter({ isSelf: false, isGuardian: true, isAdmin: false }, 16)).toBeNull();
    expect(mayEnter({ isSelf: true, isGuardian: false, isAdmin: false }, 22)).toBeNull();
    expect(mayEnter({ isSelf: false, isGuardian: false, isAdmin: false }, 22)).toMatch(/Only/);
  });
  it("works out age", () => expect(ageOn("2010-06-15", new Date("2026-06-14T00:00:00Z"))).toBe(15));
  it("offers late arrivals round the order, skipping clubs that passed", () => {
    expect(nextOffer(["A", "B", "C"], 0)).toBe("A");
    expect(nextOffer(["A", "B", "C"], 1)).toBe("B");
    expect(nextOffer(["A", "B", "C"], 2, ["C", "A"])).toBe("B");
    expect(nextOffer(["A", "B"], 0, ["A", "B"])).toBeNull();
  });
  it("lets a player decline within the allowed days", () => {
    expect(declineOpen("2027-01-04T00:00:00Z", new Date("2027-01-10T00:00:00Z"), 7)).toBe(true);
    expect(declineOpen("2027-01-04T00:00:00Z", new Date("2027-01-12T00:00:00Z"), 7)).toBe(false);
  });
  it("clamps settings", () => {
    const s = cleanSettings({ closesWeeksBeforeSeason: 999, rounds: 0, lotteryWeights: ["x", 5] });
    expect(s.closesWeeksBeforeSeason).toBe(26); expect(s.rounds).toBe(1); expect(s.lotteryWeights).toEqual([5]);
  });
});

describe("ladder to order", () => {
  it("counts each club by its best team, higher divisions above lower ones, and returns worst first", () => {
    const rows = [
      { clubId: "A", tier: 1, pos: 1 }, { clubId: "B", tier: 1, pos: 2 }, { clubId: "C", tier: 1, pos: 3 },
      { clubId: "C", tier: 2, pos: 1 }, { clubId: "D", tier: 2, pos: 1 }, { clubId: "E", tier: 2, pos: 2 }, { clubId: "A", tier: 2, pos: 3 },
    ];
    expect(worstFirstClubs(rows)).toEqual(["E", "D", "C", "B", "A"]);
  });
});

describe("arrivals and juniors", () => {
  const a = { startSeason: 2027, season: 2028, everNominated: false, completedContract: false };
  it("grandfathers players registered before the draft began", () => expect(arrivalStatus({ ...a, firstSeason: 2025 }).status).toBe("established"));
  it("treats someone never rostered as new", () => expect(arrivalStatus({ ...a, firstSeason: null }).status).toBe("new"));
  it("bars a lower-division arrival who didn't nominate for three seasons from arrival", () => {
    expect(arrivalStatus({ ...a, firstSeason: 2027, season: 2027 }).status).toBe("new");
    expect(arrivalStatus({ ...a, firstSeason: 2027, season: 2028 })).toEqual({ status: "barred_lower", barUntil: 2030 });
    expect(arrivalStatus({ ...a, firstSeason: 2027, season: 2029 }).status).toBe("barred_lower");
    expect(arrivalStatus({ ...a, firstSeason: 2027, season: 2030 }).status).toBe("established");
  });
  it("keeps a nominated player new until drafted, and frees a completed contract", () => {
    expect(arrivalStatus({ ...a, firstSeason: 2027, season: 2030, everNominated: true }).status).toBe("new");
    expect(arrivalStatus({ ...a, firstSeason: 2027, season: 2031, everNominated: true, completedContract: true }).status).toBe("established");
  });
  it("blocks a barred player from the top divisions with the year they can come up", () => {
    const r = topTwoEligibility({ tier: 1, tiersCovered: 2, clubId: "A", arrival: "barred_lower", barUntil: 2030 });
    expect(r.code).toBe("NEW_LOWER_BAR"); expect(r.reason).toContain("2030");
    expect(topTwoEligibility({ tier: 3, tiersCovered: 2, clubId: "A", arrival: "barred_lower", barUntil: 2030 }).ok).toBe(true);
  });
  it("exempts under-15s, by age on 1 January", () => {
    expect(underAge("2013-06-01", 2028)).toBe(true);   // 14
    expect(underAge("2013-01-01", 2028)).toBe(false);  // 15
    expect(underAge(undefined, 2028)).toBe(false);
    expect(topTwoEligibility({ tier: 1, tiersCovered: 2, clubId: "A", arrival: "new", underFifteen: true }).ok).toBe(true);
  });
});
