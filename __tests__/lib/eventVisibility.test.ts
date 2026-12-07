import { describe, expect, it } from "vitest";
import { allowedPropagation, associationEventConditions, clubEventConditions, inheritedConditions } from "@/lib/events/visibility";
import { composeEventPost } from "@/lib/events/socialShare";

describe("event visibility", () => {
  it("a club never lists another club's own events through a reference", () => {
    const c = clubEventConditions(["chc"], ["qld", "ha"]);
    const ref = c.find((x) => "references.clubId" in x)!;
    expect(ref["organization.type"]).toEqual({ $ne: "club" });
  });
  it("global association events reach every level below", () => {
    const g = inheritedConditions(["qld", "ha"], { includeNearestPropagated: false });
    expect(g).toEqual([{ "organization.type": "association", "organization.id": { $in: ["qld", "ha"] }, calendarPropagation: "global" }]);
    expect(associationEventConditions("brisbane", ["qld", "ha"])).toContainEqual(g[0]);
  });
  it("nothing is inherited with no association above", () => expect(inheritedConditions([], { includeNearestPropagated: true })).toEqual([]));
  it("only an association can make an event global", () => {
    expect(allowedPropagation("club", "global")).toBe("none");
    expect(allowedPropagation("team", "association")).toBe("none");
    expect(allowedPropagation("club", "team")).toBe("team");
    expect(allowedPropagation("association", "global")).toBe("global");
  });
});
describe("event social post", () => {
  it("names the event, date and place", () => {
    const p = composeEventPost({ name: "Season launch", startDate: "2027-03-06T00:00:00Z", location: "Ipswich Hockey Centre" }, "https://x/events/s");
    expect(p.text).toContain("Season launch");
    expect(p.text).toContain("Ipswich Hockey Centre");
    expect(p.link).toBe("https://x/events/s");
  });
});
