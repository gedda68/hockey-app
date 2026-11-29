import { describe, it, expect, vi, beforeEach } from "vitest";

const dbSpy = vi.fn();
vi.mock("@/lib/mongodb", () => {
  const coll = { insertOne: vi.fn(async () => ({})), find: vi.fn(() => ({ sort: () => ({ limit: () => ({ toArray: async () => [] }) }) })) };
  return {
    default: Promise.resolve({ db: (name: string) => { dbSpy(name); return { collection: () => coll }; } }),
    getDatabaseName: () => process.env.DB_NAME || "hockey-app",
  };
});

import { logMemberChange } from "@/lib/audit-log";

describe("member audit log database", () => {
  beforeEach(() => dbSpy.mockClear());
  it("writes to the app database, not a hard-coded one", async () => {
    process.env.DB_NAME = "hockey-app-test";
    await logMemberChange({ userId: "u", memberId: "m", clubId: "c", action: "update" });
    expect(dbSpy).toHaveBeenCalledWith("hockey-app-test");
    expect(dbSpy).not.toHaveBeenCalledWith("hockey");
  });
});
