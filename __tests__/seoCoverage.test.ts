import { describe, it, expect } from "vitest";
import fs from "node:fs";
import path from "node:path";

// Pages that must never appear in search: signed-in tools, orders, sign-in steps, staff pages and personal profiles.
// Each needs a layout that marks the whole folder no-index, so a new page added there is covered too.
const WEB = path.join(process.cwd(), "app/(website)");
const PRIVATE = [
  "my-umpiring", "my-pay", "nomination-status", "nominate", "change-password", "two-step", "shop-order",
  "shop/[scopeType]/[scopeId]/cart", "league/login", "league/join", "league/verify", "competitions/my-fixtures",
  "clubs/[clubId]/members", "clubs/[clubId]/teams/manage", "clubs/[clubId]/teams/new",
  "competitions/players/[memberId]", "competitions/people/[memberId]", "competitions/officials/[memberId]",
];

describe("search engine coverage", () => {
  it.each(PRIVATE)("%s is marked no-index", (dir) => {
    const file = path.join(WEB, dir, "layout.tsx");
    expect(fs.existsSync(file), `${dir} needs a layout.tsx`).toBe(true);
    expect(fs.readFileSync(file, "utf8")).toMatch(/NO_INDEX/);
  });

  it("keeps crawlers out of personal profiles and signed-in tools in robots.txt", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "app/robots.ts"), "utf8");
    for (const p of ["/competitions/players/", "/competitions/people/", "/competitions/officials/", "/my-", "/shop-order/"]) expect(src).toContain(`"${p}"`);
  });

  it("never lists player or official profiles in the sitemap", () => {
    const src = fs.readFileSync(path.join(process.cwd(), "app/sitemap.ts"), "utf8");
    expect(src).not.toMatch(/players\/|people\/|officials\//);
  });
});
