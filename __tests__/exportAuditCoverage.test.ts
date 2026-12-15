import { describe, it, expect } from "vitest";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative, sep } from "node:path";

// Every route that sends a file download must write to the export log (auditedExport), or be listed here with the reason it need not.
const ROOT = join(process.cwd(), "app", "api");
const EXEMPT: Record<string, string> = {
  "member/meetings/[id]/ics": "a calendar file for the person's own meeting",
  "member/chat/groups/[groupId]/attachments/[attachmentId]": "a chat attachment; chat access is logged separately and limited to the group",
  "member/membership-card": "the person's own membership card",
  "admin/credentials/[id]/evidence/[evidenceId]": "private evidence opens through its own logged viewer",
  "admin/exemptions/[id]/evidence/[evidenceId]": "private evidence opens through its own logged viewer",
  "public/competitions/fixtures-export": "public fixtures, nothing private",
  "public/tickets/[code]/wallet/[kind]": "the ticket holder's own wallet pass",
  "public/calendar/[token]": "a calendar feed the person subscribed to",
  "public/match-centre/[fixtureId]/ics": "a public match as a calendar entry, no personal data",
  "calendar/league": "a public calendar feed of published fixtures",
  "admin/credentials/import": "the word appears in a comment; this route reads a file, it doesn't send one",
};

function walk(dir: string, out: string[] = []): string[] {
  for (const e of readdirSync(dir)) { const p = join(dir, e); if (statSync(p).isDirectory()) walk(p, out); else if (e === "route.ts") out.push(p); }
  return out;
}
const rel = (f: string) => relative(ROOT, f).split(sep).slice(0, -1).join("/");
const sends = (src: string) => /content-disposition/i.test(src) || /xlsxHeaders\(/.test(src);

describe("export audit coverage", () => {
  const files = walk(ROOT);
  it("every route that sends a download is recorded in the export log", () => {
    const missing = files.filter((f) => sends(readFileSync(f, "utf8")) && !/auditedExport\(/.test(readFileSync(f, "utf8")) && !(rel(f) in EXEMPT)).map(rel);
    expect(missing, "Wrap these GET handlers with auditedExport(), or list them in EXEMPT with a reason").toEqual([]);
  });
  it("no exemption is stale", () => {
    const stale = Object.keys(EXEMPT).filter((k) => { const f = files.find((x) => rel(x) === k); return !f || !sends(readFileSync(f, "utf8")) && k !== "admin/credentials/import"; });
    expect(stale).toEqual([]);
  });
});
