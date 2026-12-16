import { readdirSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { GUIDES, guideForRole, searchHelp } from "@/lib/help/guides";

/** Every page route in app/, as a regex ("(group)" folders dropped, [x] segments match anything). */
function pageRoutes(dir = path.join(process.cwd(), "app"), prefix = ""): RegExp[] {
  const out: RegExp[] = [];
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) {
      if (name === "api") continue;
      const seg = /^\(.*\)$/.test(name) ? "" : `/${name}`;
      out.push(...pageRoutes(full, prefix + seg));
    } else if (/^page\.tsx?$/.test(name)) {
      const re = (prefix || "/").split("/").map((s) => (/^\[.*\]$/.test(s) ? "[^/]+" : s.replace(/[.*+?^${}()|\\]/g, "\\$&"))).join("/");
      out.push(new RegExp(`^${re}$`));
    }
  }
  return out;
}

describe("help guides", () => {
  const routes = pageRoutes();
  it("only link to screens that exist", () => {
    const missing = GUIDES.flatMap((g) => g.items).filter((i) => i.href && !routes.some((r) => r.test(i.href!))).map((i) => i.href);
    expect(missing).toEqual([]);
  });
  it("have unique guide ids and no empty text", () => {
    expect(new Set(GUIDES.map((g) => g.id)).size).toBe(GUIDES.length);
    for (const g of GUIDES) for (const i of g.items) { expect(i.title.length).toBeGreaterThan(2); expect(i.body.length).toBeGreaterThan(10); }
  });
  it("opens on the guide for a role", () => {
    expect(guideForRole("club-admin")).toBe("club-admin");
    expect(guideForRole("assoc-registrar")).toBe("assoc-admin");
    expect(guideForRole("umpire")).toBe("umpire");
    expect(guideForRole("player")).toBe("player");
    expect(guideForRole(null)).toBe("everyone");
    for (const id of ["selector", "coach", "volunteer", "parent"]) expect(GUIDES.some((g) => g.id === id)).toBe(true);
  });
  it("searches by every word, title matches first", () => {
    expect(searchHelp("availability")[0].item.title).toMatch(/can't play/);
    expect(searchHelp("zzzz")).toEqual([]);
    expect(searchHelp("x")).toEqual([]);
    expect(searchHelp("pay umpire").length).toBeGreaterThan(0);
  });
});
