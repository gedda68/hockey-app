import { describe, expect, it } from "vitest";
import { partnerRefFromRow } from "@/lib/sponsors/partnerRef";
import { applySchedule, readSchedule, scheduleFrom } from "@/lib/sponsors/schedule";
import { BookingInput, toBooking } from "@/lib/sponsors/bookings";

const partners = [{ name: "Acme", url: "https://acme.test" }, { name: "Zed", url: "https://zed.test" }];
const acme = partnerRefFromRow("Acme", "https://acme.test");
const entry = (over = {}) => ({ partnerRef: acme, startDate: "2027-03-01", endDate: "2027-03-31", placement: "both", ...over });

describe("sponsor schedule", () => {
  it("leaves everyone alone when nothing is date-controlled", () => {
    expect(applySchedule(partners, [], "site", "2027-03-05")).toEqual(partners);
    expect(applySchedule(partners, undefined, "site", "2027-03-05")).toEqual(partners);
    expect(applySchedule(partners, "junk", "site", "2027-03-05")).toEqual(partners);
  });
  it("shows a controlled sponsor only inside its dates", () => {
    const s = [entry()];
    expect(applySchedule(partners, s, "site", "2027-03-05").map((p) => p.name)).toEqual(["Acme", "Zed"]);
    expect(applySchedule(partners, s, "site", "2027-02-28").map((p) => p.name)).toEqual(["Zed"]);
    expect(applySchedule(partners, s, "site", "2027-04-01").map((p) => p.name)).toEqual(["Zed"]);
    expect(applySchedule(partners, s, "site", "2027-03-31").map((p) => p.name)).toEqual(["Acme", "Zed"]);
  });
  it("respects where it is booked, and several bookings", () => {
    expect(applySchedule(partners, [entry({ placement: "portal" })], "site", "2027-03-05").map((p) => p.name)).toEqual(["Zed"]);
    expect(applySchedule(partners, [entry({ placement: "portal" })], "portal", "2027-03-05").map((p) => p.name)).toEqual(["Acme", "Zed"]);
    const two = [entry(), entry({ startDate: "2027-06-01", endDate: "2027-06-30" })];
    expect(applySchedule(partners, two, "site", "2027-06-10").map((p) => p.name)).toEqual(["Acme", "Zed"]);
    expect(applySchedule(partners, two, "site", "2027-05-10").map((p) => p.name)).toEqual(["Zed"]);
  });
  it("keeps only live, display-controlling bookings, and ignores malformed stored entries", () => {
    const mk = (over: Record<string, unknown>) => toBooking(BookingInput.parse({ partnerName: "Acme", partnerUrl: "https://acme.test", startDate: "2027-03-01", endDate: "2027-03-31", ...over }), "b");
    expect(scheduleFrom([mk({ controlsDisplay: true }), mk({}), { ...mk({ controlsDisplay: true }), cancelled: true }])).toHaveLength(1);
    expect(readSchedule([entry(), { partnerRef: 1 }, null])).toHaveLength(1);
  });
  it("sponsor email is on unless switched off", () => {
    const mk = (over: Record<string, unknown>) => toBooking(BookingInput.parse({ partnerName: "A", startDate: "2027-03-01", endDate: "2027-03-31", ...over }), "b");
    expect(mk({}).emailSponsor).toBe(true);
    expect(mk({ emailSponsor: false }).emailSponsor).toBe(false);
    expect(mk({}).controlsDisplay).toBe(false);
  });
});
