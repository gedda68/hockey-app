import { describe, expect, it } from "vitest";
import { partnerRefFromRow } from "@/lib/analytics/partnerStripClick";
import { BookingInput, bookingState, deliveryOf, toBooking } from "@/lib/sponsors/bookings";

const mk = (over: Record<string, unknown> = {}) =>
  toBooking(BookingInput.parse({ partnerName: "Acme", partnerUrl: "https://acme.test", startDate: "2027-03-01", endDate: "2027-03-10", placement: "both", agreedImpressions: 1000, feeDollars: 250.5, ...over }), "b1");
const ref = partnerRefFromRow("Acme", "https://acme.test");
const row = (day: string, impressions: number, source = "site", clicks = 0) => ({ partnerRef: ref, label: "Acme", day, source, impressions, clicks });

describe("sponsor bookings", () => {
  it("validates dates and stores the fee in cents under the same reference the report uses", () => {
    expect(BookingInput.safeParse({ partnerName: "A", startDate: "2027-03-10", endDate: "2027-03-01" }).success).toBe(false);
    expect(BookingInput.safeParse({ partnerName: "", startDate: "2027-03-01", endDate: "2027-03-02" }).success).toBe(false);
    const b = mk();
    expect(b.feeCents).toBe(25050);
    expect(b.partnerRef).toBe(ref);
  });
  it("knows upcoming, running, ended and cancelled", () => {
    const b = mk();
    expect(bookingState(b, "2027-02-28")).toBe("upcoming");
    expect(bookingState(b, "2027-03-10")).toBe("running");
    expect(bookingState(b, "2027-03-11")).toBe("ended");
    expect(bookingState({ ...b, cancelled: true }, "2027-03-05")).toBe("cancelled");
  });
  it("counts only days inside the booking, up to today, in the booked places", () => {
    const b = mk({ placement: "site" });
    const rows = [row("2027-02-28", 99), row("2027-03-02", 100), row("2027-03-03", 50, "portal"), row("2027-03-04", 200, "site", 3), row("2027-03-09", 999)];
    const d = deliveryOf(b, rows, "2027-03-05");
    expect(d.impressions).toBe(300);
    expect(d.clicks).toBe(3);
    expect(d.percent).toBe(30);
    expect(d.daysLeft).toBe(5);
  });
  it("judges pace against an even spread", () => {
    const b = mk(); // 1000 over 10 days; by the end of day 5 expect 500
    expect(deliveryOf(b, [row("2027-03-02", 520)], "2027-03-05").pace).toBe("on_track");
    expect(deliveryOf(b, [row("2027-03-02", 700)], "2027-03-05").pace).toBe("ahead");
    expect(deliveryOf(b, [row("2027-03-02", 100)], "2027-03-05").pace).toBe("behind");
    expect(deliveryOf(b, [row("2027-03-02", 1200)], "2027-03-05").pace).toBe("met");
    expect(deliveryOf(b, [], "2027-02-01").pace).toBe("not_started");
    expect(deliveryOf(b, [row("2027-03-02", 100)], "2027-04-01").pace).toBe("behind");
    expect(deliveryOf(mk({ agreedImpressions: undefined }), [], "2027-03-05").pace).toBe("no_target");
  });
});

import { deliveryDetail } from "@/lib/sponsors/bookings";
import { proofSummary, renderProofOfDelivery } from "@/lib/sponsors/proofHtml";

describe("proof of delivery", () => {
  const b = mk({ placement: "site" });
  const rows = [row("2027-03-02", 100, "site", 2), row("2027-03-03", 50, "portal"), row("2027-03-04", 200)];
  it("lists each day to today, with the booked place only", () => {
    const d = deliveryDetail(b, rows, "2027-03-05");
    expect(d.daily.map((x) => x.day)).toEqual(["2027-03-01", "2027-03-02", "2027-03-03", "2027-03-04", "2027-03-05"]);
    expect(d.impressions).toBe(300);
    expect(d.bySource.site.impressions).toBe(300);
    expect(d.bySource.portal.impressions).toBe(0);
  });
  it("says it plainly", () => {
    expect(proofSummary(b, deliveryDetail(b, rows, "2027-03-05"))).toContain("30% of the 1,000 agreed");
    expect(proofSummary(b, deliveryDetail(b, [row("2027-03-02", 1200)], "2027-03-12"))).toContain("Delivered in full");
    expect(proofSummary(b, deliveryDetail(b, rows, "2027-04-01"))).toContain("700 short");
    expect(proofSummary(b, deliveryDetail(b, [], "2027-02-01"))).toContain("starts on 1 March 2027");
  });
  it("makes a page, safe against odd names", () => {
    const evil = mk({ partnerName: "<script>x</script>" });
    const html = renderProofOfDelivery({ orgName: "Chargers & Co", booking: evil, delivery: deliveryDetail(evil, [], "2027-03-05"), generatedAt: new Date("2027-03-05T00:00:00Z") });
    expect(html).toContain("&lt;script&gt;");
    expect(html).not.toContain("<script>x");
    expect(html).toContain("Chargers &amp; Co");
  });
});
