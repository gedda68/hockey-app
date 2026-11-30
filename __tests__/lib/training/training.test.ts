import { afterEach, describe, expect, it, vi } from "vitest";
import { dbName, isTrainingMode, trainingDbProblem } from "@/lib/dbName";
import { buildPeople } from "@/lib/training/people";
import { captureOutbound, plain, TRAINING_OUTBOX } from "@/lib/training/outbox";
import { guardianIdsFromRelated, isMinor } from "@/lib/access/guardians";
import { getPaymentGatewayMode } from "@/lib/payments/paymentGateway";
import { fakeDb } from "../../helpers/fakeDb";

afterEach(() => { vi.unstubAllEnvs(); });

describe("training database guard", () => {
  it("behaves as before outside training mode", () => {
    vi.stubEnv("APP_MODE", ""); vi.stubEnv("DB_NAME", "");
    expect(isTrainingMode()).toBe(false);
    expect(dbName()).toBe("hockey-app");
    vi.stubEnv("DB_NAME", "anything");
    expect(dbName()).toBe("anything");
  });
  it("refuses to run a training site on the live database or any database not named for training", () => {
    vi.stubEnv("APP_MODE", "training");
    vi.stubEnv("DB_NAME", "");
    expect(() => dbName()).toThrow(/live database/);
    vi.stubEnv("DB_NAME", "hockey-app-prod");
    expect(() => dbName()).toThrow(/training or sandbox/);
    vi.stubEnv("DB_NAME", "hockey-app-training");
    expect(dbName()).toBe("hockey-app-training");
    vi.stubEnv("DB_NAME", "Hockey-Sandbox");
    expect(dbName()).toBe("Hockey-Sandbox");
  });
  it("explains the problem for the seed script", () => {
    expect(trainingDbProblem("hockey-app")).toMatch(/live/);
    expect(trainingDbProblem("hockey-app-training")).toBeNull();
  });
  it("only ever uses the pretend payment flow on a training site", () => {
    vi.stubEnv("APP_MODE", "training"); vi.stubEnv("PAYMENT_GATEWAY_MODE", "stripe");
    expect(getPaymentGatewayMode()).toBe("simulate");
    vi.stubEnv("APP_MODE", ""); expect(getPaymentGatewayMode()).toBe("stripe");
  });
});

describe("training people", () => {
  const clubs = [{ id: "club-a" }, { id: "club-b" }];
  const now = new Date("2026-12-01T00:00:00Z");
  const people = buildPeople(clubs, { now });
  it("is repeatable and has unique ids", () => {
    expect(buildPeople(clubs, { now })).toEqual(people);
    expect(new Set(people.map((p) => p.memberId)).size).toBe(people.length);
  });
  it("is entirely fictional and undeliverable", () => {
    for (const p of people) { expect(p.contact.email).toMatch(/@training\.invalid$/); expect(p.contact.mobile).toMatch(/^0400\d{6}$/); expect(p.training).toBe(true); }
  });
  it("links every child to a parent in the same family and club", () => {
    const byId = new Map(people.map((p) => [p.memberId, p]));
    const kids = people.filter((p) => isMinor(p.personalInfo.dateOfBirth, now));
    expect(kids.length).toBeGreaterThan(10);
    for (const k of kids) {
      const [g] = guardianIdsFromRelated(k.personalInfo.relatedMembers);
      const parent = byId.get(g)!;
      expect(parent.family.familyId).toBe(k.family.familyId);
      expect(parent.clubId).toBe(k.clubId);
      expect(isMinor(parent.personalInfo.dateOfBirth, now)).toBe(false);
      expect(parent.personalInfo.lastName).toBe(k.personalInfo.lastName);
    }
  });
});

describe("outbox", () => {
  it("keeps what would have been sent", async () => {
    const { db, data } = fakeDb({});
    await captureOutbound(db, { channel: "email", to: "a@training.invalid", subject: "Hi", body: plain("<style>x{}</style><p>Hello <b>there</b></p>") });
    expect(data[TRAINING_OUTBOX][0]).toMatchObject({ channel: "email", to: "a@training.invalid", subject: "Hi", body: "Hello there" });
  });
});
