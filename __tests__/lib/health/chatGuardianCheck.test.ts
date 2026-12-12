import { describe, it, expect } from "vitest";
import { assessClub } from "@/lib/health/clubHealth";

const kid = (id: string) => ({ memberId: id, personalInfo: { firstName: id, lastName: "K", dateOfBirth: "2016-01-01" }, membership: { status: "active" } });

describe("under-16s chat can't place", () => {
  it("lists them with a plain reason, and nothing when everyone is covered", () => {
    const members = [kid("A"), kid("B")];
    const withGap = assessClub({ members, teams: [], chatNoGuardian: new Set(["A"]) });
    const c = withGap.checks.find((x) => x.id === "chat-no-guardian");
    expect(c?.count).toBe(1);
    expect(c?.issues[0]).toMatchObject({ memberId: "A" });
    expect(c?.issues[0].detail).toMatch(/can't be in any chat/);
    expect(assessClub({ members, teams: [] }).checks.find((x) => x.id === "chat-no-guardian")?.count).toBe(0);
  });
});
