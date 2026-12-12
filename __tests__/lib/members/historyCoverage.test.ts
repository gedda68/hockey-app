import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

// Every place that changes a person's own record (not just the admin edit screen) must leave a history entry.
const MUST_RECORD = [
  "app/api/admin/members/route.ts",
  "app/api/admin/members/[id]/route.ts",
  "app/api/member/my-profile/route.ts",
  "app/api/member/my-profile/details/route.ts",
  "app/api/member/my-profile/medical-items/route.ts",
  "app/api/member/my-profile/photo/route.ts",
  "app/api/registration/submit/route.ts",
  "app/api/clubs/[clubId]/register/route.ts",
  "app/api/clubs/[clubId]/members/route.ts",
  "lib/bulk-import/importers/people.ts",
  "app/api/admin/role-holders/route.ts",
  "app/api/member/role-appointments/[id]/route.ts",
  "app/api/admin/roles/expire/route.ts",
];

describe("member change history coverage", () => {
  for (const f of MUST_RECORD) {
    it(`${f} records a history entry`, () => {
      expect(readFileSync(join(process.cwd(), f), "utf8")).toMatch(/recordMemberChange\(/);
    });
  }
});
