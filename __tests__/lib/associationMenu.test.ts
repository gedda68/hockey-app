import { describe, expect, it } from "vitest";
import { buildMenuForUser, groupMenuBySection } from "@/lib/admin/buildMenu";
import type { User } from "@/lib/auth/AuthContext";

const user = (orgBelow?: { clubs: number; associations: number }): User => ({
  username: "bha", email: "", firstName: "B", lastName: "A", role: "association-admin", associationId: "bha", orgBelow,
} as User);
const groups = (u: User) => groupMenuBySection(buildMenuForUser(u));
const labels = (u: User) => groups(u).map((g) => g.label);

describe("association menu", () => {
  it("is grouped the way an association works", () => {
    const l = labels(user({ clubs: 3, associations: 2 }));
    const want = ["Competition management", "Tournament management", "Nominations for tournaments", "Selected teams", "Umpire pool", "Clubs", "Associations", "Access & roles", "Finance", "Safety & wellness", "Content", "Configuration"];
    const at = want.map((w) => l.indexOf(w));
    expect(at.every((i) => i >= 0)).toBe(true);
    expect([...at].sort((a, b) => a - b)).toEqual(at);
  });
  it("offers Clubs and Associations only when something reports to it", () => {
    const none = labels(user({ clubs: 0, associations: 0 }));
    expect(none).not.toContain("Clubs");
    expect(none).not.toContain("Associations");
    expect(labels(user({ clubs: 2, associations: 0 }))).toContain("Clubs");
    expect(labels(user({ clubs: 2, associations: 0 }))).not.toContain("Associations");
    expect(labels(user())).not.toContain("Clubs");
  });
  it("calls for nominations cover players, coaches, umpires, selectors and other officials", () => {
    const g = groups(user({ clubs: 1, associations: 0 })).find((x) => x.label === "Nominations for tournaments")!;
    const call = g.items.find((i) => i.label === "Call for nominations")!;
    expect(call.subItems?.map((s) => s.label)).toEqual(["Players (representative teams)", "Coaches", "Selectors", "Umpires", "Other officials"]);
  });
  it("competition management points at this association", () => {
    const g = groups(user()).find((x) => x.label === "Competition management")!;
    expect(g.items.map((i) => i.href)).toContain("/admin/associations/bha/draw-generator");
  });
  it("club roles keep their own menu", () => {
    const c = groupMenuBySection(buildMenuForUser({ username: "c", email: "", firstName: "", lastName: "", role: "club-admin", clubId: "chc", clubSlug: "chc" } as User)).map((g) => g.label);
    expect(c).not.toContain("Competition management");
  });
});
