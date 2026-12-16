import { describe, expect, it } from "vitest";
import { BookingInput, deliveryDetail, toBooking } from "@/lib/sponsors/bookings";
import { adminRenewalEmail, dueWindow, sponsorRenewalEmail } from "@/lib/sponsors/renewal";

const b = toBooking(BookingInput.parse({ partnerName: "Acme <Co>", startDate: "2027-01-01", endDate: "2027-03-31", agreedImpressions: 1000, contactEmail: "a@acme.test" }), "b1");

describe("sponsor renewal reminders", () => {
  it("is due a month ahead, then a week ahead, never after the end or when cancelled", () => {
    expect(dueWindow(b, "2027-02-15")).toBeNull();
    expect(dueWindow(b, "2027-03-01")).toBe(30);
    expect(dueWindow(b, "2027-03-20")).toBe(30);
    expect(dueWindow(b, "2027-03-24")).toBe(7);
    expect(dueWindow(b, "2027-03-31")).toBe(7);
    expect(dueWindow(b, "2027-04-01")).toBeNull();
    expect(dueWindow({ ...b, cancelled: true }, "2027-03-25")).toBeNull();
  });
  it("makes the admin email with a link and the sponsor email without one", () => {
    const d = deliveryDetail(b, [], "2027-03-25");
    const a = adminRenewalEmail({ orgName: "Chargers", booking: b, delivery: d, window: 7, appUrl: "https://app.test/" });
    expect(a.subject).toContain("ending in 6 days");
    expect(a.html).toContain("https://app.test/admin/sponsor-bookings");
    expect(a.html).toContain("Acme &lt;Co&gt;");
    expect(a.html).not.toContain("<Co>");
    const s = sponsorRenewalEmail({ orgName: "Chargers", booking: b, delivery: d, window: 30 });
    expect(s.subject).toContain("within a month");
    expect(s.html).not.toContain("/admin/");
    expect(s.text).toContain("31 March 2027");
  });
});
