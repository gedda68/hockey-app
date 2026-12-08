import { existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { associationHubGroups } from "@/lib/admin/associationHub";

const ROOT = join(process.cwd(), "app", "(admin)");
/** Does a page exist for this URL path (dynamic [segments] match anything)? */
function pageExists(path: string, dir = ROOT): boolean {
  const segs = path.split("/").filter(Boolean);
  if (!segs.length) return existsSync(join(dir, "page.tsx"));
  const [first, ...rest] = segs;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory()) continue;
    const isGroup = /^\(.*\)$/.test(e.name);
    const isParam = /^\[.*\]$/.test(e.name);
    if (isGroup && pageExists(path, join(dir, e.name))) return true;
    if ((e.name === first || isParam) && pageExists("/" + rest.join("/"), join(dir, e.name))) return true;
  }
  return false;
}

describe("association portal", () => {
  const groups = associationHubGroups("bha");
  it("every shortcut opens a page that exists", () => {
    const missing = groups.flatMap((g) => g.links).map((l) => l.href.split("?")[0]).filter((h) => !pageExists(h));
    expect(missing).toEqual([]);
  });
  it("covers what an association runs", () => {
    const keys = groups.map((g) => g.key);
    expect(keys).toEqual(expect.arrayContaining(["competitions", "representative", "officials", "events", "people"]));
  });
  it("calls for coaches and selectors open the nomination form", () => {
    const calls = groups.flatMap((g) => g.links).filter((l) => /^Call for/.test(l.label));
    expect(calls.length).toBeGreaterThanOrEqual(2);
    for (const c of calls) expect(c.href).toContain("nomination-windows?new=");
  });
});
