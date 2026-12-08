import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { portalMenu } from "@/lib/public/portalMenu";
import { PUBLIC_NAV } from "@/lib/public/publicNav";

// Every link in the public and admin menus must open a real page. A link whose page isn't built yet has to be listed
// here (it then opens the "Still to be done" page) so unbuilt pages are visible and can't be forgotten.
const PLANNED = new Set<string>([
  "/officials",
  "/representative/selected-teams",
  "/representative/trials",
  "/representative/training",
  "/admin/registrations",
]);

const APP = join(process.cwd(), "app");
const routes: string[][] = [];
(function walk(dir: string) {
  for (const f of readdirSync(dir)) {
    const p = join(dir, f);
    if (statSync(p).isDirectory()) walk(p);
    else if (/^page\.(tsx|ts|jsx)$/.test(f)) {
      routes.push(relative(APP, dir).split(sep).filter((s) => s && !(s.startsWith("(") && s.endsWith(")"))));
    }
  }
})(APP);

const isReal = (href: string) => {
  const segs = href.split(/[?#]/)[0].split("/").filter(Boolean);
  // The "still to be done" catch-alls don't count as real pages
  return routes.some((r) => !r.some((s) => s.startsWith("[...")) && r.length === segs.length && r.every((s, i) => (s.startsWith("[") && s.endsWith("]")) || s === segs[i]));
};

function staticHrefs(file: string, adminScoped = false): string[] {
  const s = readFileSync(join(process.cwd(), file), "utf8");
  const out: string[] = [];
  for (const m of s.matchAll(/href:\s*(x\(|a\()?["'`](\/[^"'`$?#]*)/g)) {
    if (m[2].includes("${")) continue;
    out.push(m[1] || adminScoped ? `/admin/associations/ID${m[2]}` : m[2]);
  }
  return out;
}

describe("menu links open real pages", () => {
  const public_ = [
    ...portalMenu("/associations/x").flatMap((i) => [i.href, ...(i.children ?? []).map((c) => c.href)]),
    ...PUBLIC_NAV.flatMap((n) => [n.href, ...(n.groups ?? []).flatMap((g) => g.links.map((l) => l.href))]),
  ].filter((h): h is string => Boolean(h) && h !== "/associations/x");
  const admin = [
    ...staticHrefs("lib/admin/associationMenu.ts"),
    ...staticHrefs("lib/admin/associationHub.ts"),
    ...staticHrefs("app/(admin)/admin/global-config/menuConfig.ts"),
  ].filter((h) => !h.startsWith("/admin/configuration/go"));
  const all = [...new Set([...public_, ...admin])];

  it("every link is a real page or is listed as planned", () => {
    const dead = all.filter((h) => !isReal(h) && !PLANNED.has(h));
    expect(dead, "These menu links have no page: build it or add it to PLANNED").toEqual([]);
  });
  it("planned list has no stale entries", () => {
    const stale = [...PLANNED].filter((h) => isReal(h));
    expect(stale, "These now have a real page: remove them from PLANNED").toEqual([]);
  });
});
