/** Every client file that sends a DELETE must ask the person first (window.confirm / prompt / confirm dialog). */
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const ROOT = join(process.cwd());
const EXEMPT: Record<string, string> = {
  "components/admin/associations/AssociationsList.tsx": "deleteTarget confirmation modal",
  "app/(admin)/admin/competitions": "ladder deletion uses window.prompt",
};
function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) {
    if (e === "node_modules" || e === "api" || e.startsWith(".")) continue;
    const p = join(dir, e);
    if (statSync(p).isDirectory()) walk(p, out);
    else if (/\.tsx$/.test(e)) out.push(p);
  }
  return out;
}
describe("delete confirmation", () => {
  it("every client file that issues a DELETE asks first", () => {
    const files = [...walk(join(ROOT, "app")), ...walk(join(ROOT, "components"))];
    const bad = files
      .map((f) => ({ r: f.slice(ROOT.length + 1).replace(/\\/g, "/"), s: readFileSync(f, "utf8") }))
      .filter(({ r, s }) => /method:\s*["']DELETE["']/.test(s) && !/confirm\(|prompt\(|askConfirm\(|askText\(|ConfirmDialog|useConfirm/.test(s) && !Object.keys(EXEMPT).some((k) => r.startsWith(k)))
      .map((x) => x.r);
    expect(bad).toEqual([]);
  });
});
