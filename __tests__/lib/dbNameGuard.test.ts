import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { dbName } from "@/lib/dbName";

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (e === "node_modules" || e === ".next") continue;
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.(ts|tsx)$/.test(e)) out.push(p);
  }
  return out;
}

describe("database name is decided in one place", () => {
  it("dbName() follows DB_NAME and falls back to hockey-app", () => {
    const prev = process.env.DB_NAME;
    process.env.DB_NAME = "  other-db ";
    expect(dbName()).toBe("other-db");
    delete process.env.DB_NAME;
    expect(dbName()).toBe("hockey-app");
    if (prev !== undefined) process.env.DB_NAME = prev;
  });

  it("no app code opens a database by a literal name", () => {
    const offenders: string[] = [];
    for (const dir of ["app", "components", "lib"]) {
      for (const f of walk(join(process.cwd(), dir))) {
        if (f.endsWith(join("lib", "dbName.ts"))) continue;
        const src = readFileSync(f, "utf8");
        if (/\.db\(\s*"[^"]+"\s*\)/.test(src) || /DB_NAME\s*(\|\||\?\?)\s*"hockey-app"/.test(src)) offenders.push(f.replace(process.cwd(), ""));
      }
    }
    expect(offenders).toEqual([]);
  });
});
