import { describe, expect, it } from "vitest";
import { associationEventConditions, clubEventConditions, eventSharingFields } from "@/lib/events/visibility";
import { sharedDownConditions } from "@/lib/sharing/reach";
import { composeEventPost } from "@/lib/events/socialShare";

describe("event visibility", () => {
  it("a club never lists another club's own events through a reference", () => {
    const c = clubEventConditions(["chc"], ["qld", "ha"]);
    expect(c.find((x) => "references.clubId" in x)!["organization.type"]).toEqual({ $ne: "club" });
  });
  it("clubs and associations are shared with separately", () => {
    const club = clubEventConditions(["chc"], ["qld", "ha"]).filter((c) => "sharing.clubs" in c);
    expect(club).toHaveLength(1);
    expect(club[0]["organization.id"]).toEqual({ $in: ["qld", "ha"] });
    const assoc = associationEventConditions("brisbane", ["qld", "ha"]).filter((c) => "sharing.childAssociations" in c);
    expect(assoc).toHaveLength(1);
    expect(associationEventConditions("brisbane", ["qld"]).some((c) => "sharing.clubs" in c)).toBe(false);
  });
  it("nothing is inherited with no association above", () => expect(sharedDownConditions([], "club", { type: "t", id: "i" })).toEqual([]));
  it("only an association can share an event", () => {
    expect(eventSharingFields("club", { sharing: { clubs: true }, calendarPropagation: "global" })).toEqual({ sharing: { childAssociations: false, clubs: false }, calendarPropagation: "none" });
    expect(eventSharingFields("club", { calendarPropagation: "team" }).calendarPropagation).toBe("team");
    expect(eventSharingFields("association", { sharing: { clubs: true } })).toEqual({ sharing: { childAssociations: false, clubs: true }, calendarPropagation: "association" });
    expect(eventSharingFields("association", { sharing: { clubs: true, childAssociations: true } }).calendarPropagation).toBe("global");
    expect(eventSharingFields("association", { calendarPropagation: "global" }).sharing).toEqual({ childAssociations: true, clubs: true });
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
