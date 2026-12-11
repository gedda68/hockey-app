import { describe, expect, it } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

// A browser component that imports code which reads cookies, headers or the database breaks the build ("next/headers"
// in a Client Component). Type-only imports are erased and are fine.
const SERVER_ONLY = ["@/lib/mongodb", "@/lib/auth/session", "@/lib/insights/server", "@/lib/insights/share", "@/lib/insights/publicFigures", "@/lib/public/clubSiteContent", "@/lib/public/portalFrame", "next/headers"];

function walk(dir: string, out: string[] = []): string[] {
  for (const n of readdirSync(dir)) {
    if (n === "node_modules" || n === ".next" || n.startsWith(".")) continue;
    const p = join(dir, n);
    if (statSync(p).isDirectory()) walk(p, out); else if (/\.tsx?$/.test(n)) out.push(p);
  }
  return out;
}

describe("client components", () => {
  it("do not import server-only modules", () => {
    const bad: string[] = [];
    for (const f of [...walk("components"), ...walk("app")]) {
      const s = readFileSync(f, "utf8");
      if (!/^\s*["']use client["']/m.test(s.split("\n").slice(0, 5).join("\n"))) continue;
      for (const m of s.matchAll(/^import\s+(?!type\b)([^;]*?)\s+from\s+["']([^"']+)["']/gm)) {
        const names = m[1];
        if (/^\{[^}]*\}$/.test(names.trim()) && names.split(",").every((x) => /^\s*\{?\s*type\s/.test(x) || !x.replace(/[{}\s]/g, ""))) continue; // only type names
        if (SERVER_ONLY.includes(m[2])) bad.push(`${f} imports ${m[2]}`);
      }
    }
    expect(bad).toEqual([]);
  });
});
