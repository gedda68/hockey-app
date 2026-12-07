import { describe, expect, it } from "vitest";
import { superAdminCover } from "@/lib/auth/accountServer";

const dbWith = (users: Record<string, unknown>[]) => ({ collection: () => ({ find: () => ({ toArray: async () => users }) }) }) as never;

describe("superAdminCover", () => {
  it("counts only active super admins and those with 2-step", async () => {
    const r = await superAdminCover(dbWith([
      { status: "active", twoStep: { enabled: true } },
      { status: "active" },
      { status: "inactive", twoStep: { enabled: true } },
    ]));
    expect(r).toEqual({ active: 2, withTwoStep: 1 });
  });
  it("reports a single super admin", async () => {
    expect(await superAdminCover(dbWith([{ status: "active" }]))).toEqual({ active: 1, withTwoStep: 0 });
  });
});
