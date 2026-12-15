import { describe, expect, it } from "vitest";
import { buildAdminDigestEmail, digestItems, type DigestCounts } from "@/lib/admin/adminDigest";

const zero: DigestCounts = { resultsToApprove: 0, resultsMissing: 0, matchesWithoutUmpires: 0, declinedUmpireSlots: 0, umpireReportsOverdue: 0 };

describe("weekly admin digest", () => {
  it("leaves out anything at zero and links to the right place", () => {
    expect(digestItems(zero, "bha")).toEqual([]);
    const items = digestItems({ ...zero, resultsToApprove: 3, umpireReportsOverdue: 1 }, "bha");
    expect(items.map((i) => i.key)).toEqual(["resultsToApprove", "umpireReportsOverdue"]);
    expect(items[1].label).toBe("umpire match report overdue");
    expect(items[0].label).toBe("results waiting for approval");
    expect(items[1].href).toBe("/admin/associations/bha/match-reports");
  });

  it("builds an email that lists the items, or says all is clear", () => {
    const mail = buildAdminDigestEmail({ associationName: "Brisbane <HA>", weekLabel: "Week of 14 Dec 2026", items: digestItems({ ...zero, matchesWithoutUmpires: 2 }, "bha"), appUrl: "https://app.example" });
    expect(mail.subject).toContain("Week of 14 Dec 2026");
    expect(mail.text).toContain("2 matches in the next 7 days with no umpires: https://app.example/admin/associations/bha/officiating-report");
    expect(mail.html).toContain("Brisbane &lt;HA&gt;");
    expect(buildAdminDigestEmail({ associationName: "A", weekLabel: "W", items: [], appUrl: "https://x" }).text).toContain("Nothing needs your attention");
  });
});
