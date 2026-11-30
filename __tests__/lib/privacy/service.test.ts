import { describe, it, expect } from "vitest";
import { fakeDb } from "../../helpers/fakeDb";
import { buildExport, executeErasure, planErasure, erasureBlockers, unmappedCollections } from "@/lib/privacy/service";
import { SOURCES, stripFields, filterFor } from "@/lib/privacy/dataMap";
import { publicFilePath } from "@/lib/uploads/removeFile";

const seed = () => fakeDb({
  members: [
    { memberId: "m1", clubId: "c1", personalInfo: { firstName: "Ann", lastName: "Lee", displayName: "Ann Lee", dateOfBirth: "1990-01-01", photoUrl: "/uploads/players/a.jpg" }, contact: { primaryEmail: "ann@x.com" }, address: { street: "1 St" }, healthcare: { medicare: { number: "123" } }, emergencyContacts: [{ name: "Bob" }], membership: { status: "Active" } },
    { memberId: "m2", clubId: "c1", personalInfo: { firstName: "Cy", lastName: "Do" }, contact: { primaryEmail: "cy@x.com" }, membership: { status: "Active" } },
  ],
  users: [{ userId: "u1", memberId: "m1", email: "ann@x.com", passwordHash: "SECRET" }, { userId: "u2", memberId: "m2", email: "cy@x.com", passwordHash: "S2" }],
  member_notifications: [{ memberId: "m1", title: "hi" }, { memberId: "m2", title: "other" }],
  selection_exemptions: [{ exemptionId: "e1", memberId: "m1", memberName: "Ann Lee", statement: "I have a broken leg" }],
  exemption_evidence: [{ evidenceId: "ev1", exemptionId: "e1", name: "med.pdf", data: "BINARY", views: [{ by: "x" }] }, { evidenceId: "ev2", exemptionId: "e-other", name: "other.pdf" }],
  payments: [{ paymentId: "p1", memberId: "m1", status: "paid", amount: 100 }],
  member_suspensions: [],
  selection_scores: [{ memberId: "m1", score: 4, comment: "weak left side" }],
  platform_audit_log: [{ userId: "u1", userEmail: "ann@x.com", action: "POST /x" }, { userId: "u2", userEmail: "cy@x.com", action: "POST /y" }],
  fixture_lineups: [{ fixtureId: "f1", players: [{ memberId: "m1" }, { memberId: "m2" }] }],
  surprise_things: [{ memberId: "m1", note: "new feature" }],
});

describe("buildExport", () => {
  it("returns only the person's own data and never secrets", async () => {
    const { db } = seed();
    const b = await buildExport(db, "m1");
    const cols = b.sections.map((s) => s.collection);
    expect(cols).toContain("members");
    expect(cols).toContain("users");
    expect(JSON.stringify(b)).not.toContain("SECRET");
    expect(JSON.stringify(b)).not.toContain("cy@x.com");
    expect(JSON.stringify(b)).not.toContain("S2");
  });
  it("lists evidence files without their contents and finds them through the exemption", async () => {
    const { db } = seed();
    const b = await buildExport(db, "m1");
    const ev = b.sections.find((s) => s.collection === "exemption_evidence")!;
    expect(ev.count).toBe(1);
    expect(ev.records[0]).not.toHaveProperty("data");
    expect(ev.records[0]).not.toHaveProperty("views");
    expect(ev.records[0].name).toBe("med.pdf");
  });
  it("holds back selectors' opinions and says why", async () => {
    const { db } = seed();
    const b = await buildExport(db, "m1");
    expect(b.sections.find((s) => s.collection === "selection_scores")).toBeUndefined();
    expect(b.withheld.map((w) => w.collection)).toContain("selection_scores");
    expect(JSON.stringify(b)).not.toContain("weak left side");
  });
});

describe("ids", () => {
  it("finds logins that hold the record's database id instead of the member id", async () => {
    const { db, data } = fakeDb({ members: [{ _id: "507f1f77bcf86cd799439011", memberId: "m1" }], users: [{ userId: "u1", memberId: "507f1f77bcf86cd799439011", passwordHash: "S" }], platform_audit_log: [{ userId: "u1", userEmail: "a@x.com" }] });
    await executeErasure(db, "m1", { requestId: "pr-1" });
    expect(data.users).toHaveLength(0);
    expect(data.platform_audit_log[0].userEmail).toBe("erased-user");
  });
});

describe("erasure", () => {
  it("plans each source: delete, anonymise or retain with the reason", async () => {
    const { db } = seed();
    const p = await planErasure(db, "m1");
    const by = Object.fromEntries(p.lines.map((l) => [l.collection, l]));
    expect(by.users.action).toBe("delete");
    expect(by.members.action).toBe("anonymise");
    expect(by.payments.action).toBe("retain");
    expect(by.payments.reason).toMatch(/7 years/);
    expect(by.exemption_evidence.count).toBe(1);
    expect(p.blockers).toEqual([]);
  });
  it("removes personal data, keeps the records the law requires, and leaves other people alone", async () => {
    const { db, data } = seed();
    const removed: string[] = [];
    const r = await executeErasure(db, "m1", { requestId: "pr-1", removeFile: async (u) => { removed.push(u); return true; } });
    const m1 = data.members.find((m) => m.memberId === "m1")!;
    expect(m1.personalInfo.firstName).toBe("Former");
    expect(m1.personalInfo.displayName).toBe("Former member");
    expect(m1.personalInfo.dateOfBirth).toBeUndefined();
    expect(m1.personalInfo.photoUrl).toBeUndefined();
    expect(m1.contact).toBeUndefined();
    expect(m1.address).toBeUndefined();
    expect(m1.healthcare).toBeUndefined();
    expect(m1.emergencyContacts).toBeUndefined();
    expect(m1.membership.status).toBe("Inactive");
    expect(m1.erasedAt).toBeTruthy();
    expect(removed).toEqual(["/uploads/players/a.jpg"]);
    expect(r.filesRemoved).toBe(1);
    expect(data.users.map((u) => u.userId)).toEqual(["u2"]);
    expect(data.member_notifications).toHaveLength(1);
    expect(data.exemption_evidence.map((e) => e.evidenceId)).toEqual(["ev2"]);
    expect(data.selection_exemptions[0].statement).toBeUndefined();
    expect(data.selection_exemptions[0].memberName).toBe("Former member");
    expect(data.payments).toHaveLength(1);
    expect(data.selection_scores).toHaveLength(1);
    expect(data.fixture_lineups[0].players).toHaveLength(2);
    expect(data.platform_audit_log.find((a) => a.userId === "u1")!.userEmail).toBe("erased-user");
    expect(data.platform_audit_log.find((a) => a.userId === "u2")!.userEmail).toBe("cy@x.com");
    expect(data.members.find((m) => m.memberId === "m2")!.contact.primaryEmail).toBe("cy@x.com");
  });
  it("can be run again safely", async () => {
    const { db } = seed();
    await executeErasure(db, "m1", { requestId: "pr-1" });
    const again = await executeErasure(db, "m1", { requestId: "pr-1" });
    expect(again.done.filter((d) => d.action === "delete")).toEqual([]);
  });
  it("is blocked by a suspension in force or unpaid payments", async () => {
    const s2 = fakeDb({ member_suspensions: [{ memberId: "m1", status: "active", from: "2026-01-01" }], payments: [{ memberId: "m1", status: "pending" }] });
    const b = await erasureBlockers(s2.db, "m1", "2026-12-01");
    expect(b).toHaveLength(2);
    const ended = fakeDb({ member_suspensions: [{ memberId: "m1", status: "active", to: "2026-06-01" }] });
    expect(await erasureBlockers(ended.db, "m1", "2026-12-01")).toEqual([]);
  });
});

describe("coverage", () => {
  it("reports collections that hold member ids but are not in the data map", async () => {
    const { db } = seed();
    const un = await unmappedCollections(db);
    expect(un).toEqual([{ collection: "surprise_things", field: "memberId" }]);
  });
  it("every source has what it needs", () => {
    const names = new Set<string>();
    for (const s of SOURCES) {
      expect(names.has(s.collection), `duplicate ${s.collection}`).toBe(false);
      names.add(s.collection);
      expect(s.match.length, s.collection).toBeGreaterThan(0);
      if (s.onErasure === "retain") expect(s.retain?.reason, s.collection).toBeTruthy();
      if (s.onErasure === "anonymise") expect(s.anonymise, s.collection).toBeTruthy();
      if (s.via) expect(SOURCES.some((p) => p.collection === s.via!.from), `${s.collection} parent`).toBe(true);
      if (s.sensitive && s.export === true) expect(s.stripFromExport, s.collection).toBeTruthy();
    }
  });
  it("filterFor handles one id, many ids and none", () => {
    const m = SOURCES.find((s) => s.collection === "members")!;
    expect(filterFor(m, ["m1"])).toEqual({ memberId: "m1" });
    expect(filterFor(m, [])).toHaveProperty("_id");
    const nom = SOURCES.find((s) => s.collection === "rep_nominations")!;
    expect(filterFor(nom, ["m1"])).toHaveProperty("$or");
  });
  it("stripFields removes dotted fields and secrets", () => {
    expect(stripFields({ a: { b: 1, c: 2 }, passwordHash: "x", _id: 1 }, ["a.b"])).toEqual({ a: { c: 2 } });
  });
});

describe("publicFilePath", () => {
  it("only resolves plain files under icons and uploads", () => {
    expect(publicFilePath("/uploads/players/a.jpg", "/app")).toBe("/app/public/uploads/players/a.jpg");
    for (const bad of ["/etc/passwd", "/uploads/../../etc/passwd", "uploads/a.jpg", "/uploads/%2e%2e/x", "https://x.com/uploads/a.jpg", "/other/a.jpg", "/uploads"]) expect(publicFilePath(bad, "/app"), bad).toBeNull();
  });
});
