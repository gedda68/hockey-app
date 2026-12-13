import { describe, it, expect } from "vitest";
import type { Db } from "mongodb";
import { saveImport } from "@/lib/credentials/hockeyEdServer";
import { effectiveStatus, highestRank } from "@/lib/credentials/rules";
import type { PlannedRow } from "@/lib/credentials/hockeyEdImport";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
function fake(seed: Record<string, Doc[]>) {
  const data = seed;
  const col = (n: string) => {
    const rows = (data[n] ??= []);
    return {
      find: (q: Doc = {}) => { const inn = q.memberId?.$in as string[] | undefined; const r = rows.filter((d) => !inn || inn.includes(d.memberId)); const c = { limit: () => c, toArray: async () => r }; return c; },
      insertOne: async (d: Doc) => { rows.push({ ...d }); },
      updateOne: async (q: Doc, u: Doc) => {
        const d = rows.find((x) => x.credentialId === q.credentialId); if (!d) return;
        Object.assign(d, u.$set ?? {});
        for (const k of Object.keys(u.$unset ?? {})) delete d[k];
        for (const [k, v] of Object.entries(u.$push ?? {})) (d[k] ??= []).push(v);
      },
    };
  };
  return { collection: col, data } as unknown as Db & { data: Record<string, Doc[]> };
}

const row = (o: Partial<PlannedRow>): PlannedRow => ({ line: 2, outcome: "new", course: "Coach Level 1", person: "Ann Lee", memberId: "m1", kind: "coach", levelKey: "level-1", levelLabel: "Level 1", levelRank: 2, issuedOn: "2024-02-01", expiresOn: "2027-02-01", ...o });

describe("saving a HockeyEd import", () => {
  it("adds verified credentials with no evidence, the source recorded, and counts toward the highest level", async () => {
    const db = fake({ members: [{ memberId: "m1", personalInfo: { firstName: "Ann", lastName: "Lee" }, membership: { clubId: "chc" } }] });
    const r = await saveImport(db, "city", [row({}), row({ outcome: "unchanged" }), row({ outcome: "unmatched" })], { userId: "u1", name: "Reg" }, new Date("2026-12-13T00:00:00Z"));
    expect(r).toMatchObject({ created: 1, renewed: 0 });
    const c = db.data.member_credentials[0];
    expect(c).toMatchObject({ memberId: "m1", memberName: "Ann Lee", clubId: "chc", associationId: "city", status: "verified", source: "hockeyed-import", evidence: [], label: "Coach accreditation: Level 1" });
    expect(c.steps.map((s: { action: string }) => s.action)).toEqual(["lodge", "verify"]);
    expect(highestRank(db.data.member_credentials as never, "coach", new Date("2026-12-13"))).toBe(2);
    expect(db.data.credential_imports[0]).toMatchObject({ created: 1, associationId: "city" });
  });

  it("keeps a lasting accreditation lasting, and shows an expired one as expired", async () => {
    const db = fake({ members: [{ memberId: "m1", personalInfo: {}, membership: {} }] });
    await saveImport(db, "city", [row({ expiresOn: null }), row({ levelKey: "level-2", levelRank: 3, levelLabel: "Level 2", issuedOn: "2020-01-01", expiresOn: "2023-01-01" })], { userId: "u1" });
    const [lasting, old] = db.data.member_credentials;
    expect(lasting.expiresOn).toBeUndefined();
    expect(effectiveStatus(lasting as never, new Date("2040-01-01"))).toBe("verified");
    expect(effectiveStatus(old as never, new Date("2026-12-13"))).toBe("expired");
  });

  it("updates a renewal date in place and records the step", async () => {
    const db = fake({ member_credentials: [{ credentialId: "cr1", memberId: "m1", expiresOn: "2026-01-01", steps: [] }] });
    const r = await saveImport(db, "city", [row({ outcome: "update", credentialId: "cr1", expiresOn: "2029-01-01" })], { userId: "u1" });
    expect(r.renewed).toBe(1);
    expect(db.data.member_credentials[0]).toMatchObject({ expiresOn: "2029-01-01" });
    expect(db.data.member_credentials[0].steps[0]).toMatchObject({ action: "renewal-update", via: "hockeyed-import" });
    await saveImport(db, "city", [row({ outcome: "update", credentialId: "cr1", expiresOn: null })], { userId: "u1" });
    expect(db.data.member_credentials[0].expiresOn).toBeUndefined();
  });
});
