// Anything the public can reach must not read a whole collection into memory. A find() on a public path needs a .limit(), or an
// $in list of ids that bounds it. (Admin screens are checked separately in the app review.)
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const ROOTS = ["app/api/public", "app/api/league", "lib/public", "app/(website)", "lib/data"];

function files(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = join(dir, n);
    return statSync(p).isDirectory() ? files(p) : /\.(ts|tsx)$/.test(n) ? [p] : [];
  });
}

function unbounded(file: string): string[] {
  const src = readFileSync(file, "utf8");
  if (!src.includes(".toArray")) return [];
  const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const bad: string[] = [];
  const visit = (n: ts.Node) => {
    if (ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && n.expression.name.text === "toArray") {
      let chain: ts.Expression = n.expression.expression;
      let limited = false;
      let find: ts.CallExpression | null = null;
      while (ts.isCallExpression(chain) && ts.isPropertyAccessExpression(chain.expression)) {
        const name = chain.expression.name.text;
        if (name === "limit") limited = true;
        if (name === "find") { find = chain; break; }
        if (name === "aggregate") break;
        chain = chain.expression.expression;
      }
      const q = find?.arguments[0]?.getText(sf) ?? "{}";
      if (find && !limited && !(/\$in\s*:/.test(q) && !/^\{\s*\$/.test(q))) bad.push(`${file}:${sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1}`);
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  return bad;
}

describe("public queries are bounded", () => {
  it("no public path reads an unbounded find()", () => {
    const bad = ROOTS.flatMap((r) => files(r)).flatMap(unbounded);
    expect(bad).toEqual([]);
  });
});
