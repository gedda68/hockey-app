import { describe, it, expect } from "vitest";
import { fakeDb } from "../../helpers/fakeDb";
import { attentionEmail, runPrivacyMaintenance } from "@/lib/privacy/maintenance";
import { retentionCandidates } from "@/lib/privacy/retention";
import { applyObjection, applyRestriction } from "@/lib/privacy/effects";
import { buildRequest } from "@/lib/privacy/store";

const NOW = new Date("2026-12-01T00:00:00.000Z");
const req = (o: Record<string, unknown>) => ({ requestId: "r", type: "access", subjectMemberId: "m", dueAt: "2027-01-01T00:00:00.000Z", ...o });

describe("runPrivacyMaintenance", () => {
  it("removes expired notifications and old closed request records, keeps the rest", async () => {
    const { db, data } = fakeDb({
      member_notifications: [{ memberId: "a", expiresAt: "2026-11-01T00:00:00.000Z" }, { memberId: "b", expiresAt: "2027-01-01T00:00:00.000Z" }],
      privacy_requests: [
        req({ requestId: "old", status: "completed", completedAt: "2022-01-01T00:00:00.000Z" }),
        req({ requestId: "recent", status: "completed", completedAt: "2026-10-01T00:00:00.000Z" }),
        req({ requestId: "open", status: "in_progress", dueAt: "2026-11-20T00:00:00.000Z" }),
        req({ requestId: "soon", status: "received", dueAt: "2026-12-05T00:00:00.000Z" }),
        req({ requestId: "later", status: "received", dueAt: "2027-01-20T00:00:00.000Z" }),
      ],
    });
    const { result, attention } = await runPrivacyMaintenance(db, NOW);
    expect(result).toMatchObject({ notificationsPurged: 1, requestRecordsPurged: 1, overdue: 1, dueSoon: 1 });
    expect(data.privacy_requests.map((r) => r.requestId).sort()).toEqual(["later", "open", "recent", "soon"]);
    expect(attention.map((r) => r.requestId)).toEqual(["open", "soon"]);
    const mail = attentionEmail(attention, NOW, "https://x.test")!;
    expect(mail.subject).toMatch(/2/);
    expect(mail.text).toMatch(/overdue/);
    expect(mail.text).toMatch(/https:\/\/x.test\/admin\/privacy-requests/);
  });
  it("sends nothing when nothing needs attention", () => {
    expect(attentionEmail([], NOW)).toBeNull();
  });
});

describe("retentionCandidates", () => {
  it("proposes long-lapsed members, flags blockers and open requests, skips the erased and current", async () => {
    const { db } = fakeDb({
      members: [
        { memberId: "old", clubId: "c1", personalInfo: { firstName: "O", lastName: "Ld" }, membership: { currentPeriodEnd: "2015-12-31" } },
        { memberId: "recent", clubId: "c1", membership: { currentPeriodEnd: "2024-12-31" } },
        { memberId: "gone", clubId: "c1", erasedAt: "2025-01-01", membership: { currentPeriodEnd: "2010-12-31" } },
        { memberId: "owes", clubId: "c1", membership: { currentPeriodEnd: "2016-12-31" } },
        { memberId: "other", clubId: "c2", membership: { currentPeriodEnd: "2016-12-31" } },
      ],
      payments: [{ memberId: "owes", status: "pending" }],
      privacy_requests: [{ type: "erasure", subjectMemberId: "old", status: "in_progress" }],
    });
    const all = await retentionCandidates(db, { now: NOW });
    expect(all.map((c) => c.memberId)).toEqual(["old", "owes", "other"]);
    expect(all.find((c) => c.memberId === "old")!.openRequest).toBe(true);
    expect(all.find((c) => c.memberId === "owes")!.blockers).toHaveLength(1);
    expect((await retentionCandidates(db, { now: NOW, clubIds: ["c1"] })).map((c) => c.memberId)).toEqual(["old", "owes"]);
  });
});

describe("objection and restriction", () => {
  it("switch off optional messages off the app, keep essential ones, and mark the record", async () => {
    const { db, data } = fakeDb({ members: [{ memberId: "m1", notificationPrefs: { categories: { announcements: { email: true, sms: true }, fees: { email: true } } } }] });
    await applyObjection(db, "m1", "pr-1", NOW);
    const m = data.members[0];
    expect(m.notificationPrefs.categories.announcements).toMatchObject({ inApp: true, email: false, sms: false, social: false });
    expect(m.notificationPrefs.categories.fees.email).toBe(true);
    expect(m.fanPreferences.weeklyTipsEmail).toBe(false);
    expect(m.marketingOptOut.requestId).toBe("pr-1");
  });
  it("restriction marks the record", async () => {
    const { db, data } = fakeDb({ members: [{ memberId: "m1" }] });
    await applyRestriction(db, "m1", "pr-2", NOW);
    expect(data.members[0].processingRestricted.requestId).toBe("pr-2");
  });
});

describe("buildRequest", () => {
  it("starts the 30-day clock at receipt and begins verified only when told", () => {
    const a = buildRequest({ type: "correction", subjectMemberId: "m1", requesterRelation: "self", channel: "email", receivedAt: "2026-11-20T00:00:00.000Z", actor: { userId: "u" } }, NOW);
    expect(a.status).toBe("received");
    expect(a.dueAt.slice(0, 10)).toBe("2026-12-20");
    expect(a).not.toHaveProperty("identityVerified");
    const b = buildRequest({ type: "correction", subjectMemberId: "m1", requesterRelation: "self", channel: "portal", identityVerified: true, identityMethod: "signed_in", actor: { userId: "u" } }, NOW);
    expect(b.status).toBe("in_progress");
    expect(b.identityMethod).toBe("signed_in");
  });
});
