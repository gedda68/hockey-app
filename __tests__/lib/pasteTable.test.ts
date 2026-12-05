// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { tableFromClipboard } from "@/lib/public/pasteTable";
import { sanitizeSiteHtml } from "@/lib/utils/sanitizeServer";

describe("paste a table", () => {
  it("cleans an Excel-style table (junk styles, classes, colours, bold)", () => {
    const html = `<html><body><!--StartFragment--><table class="xl65" style="border-collapse:collapse"><tr style="height:15pt"><td class="xl66" style="background:#FFFF00;mso-number-format:General">Team</td><td><b>Pts</b></td></tr><tr><td colspan="2" style="background:white">Total<br>row</td></tr></table><!--EndFragment--></body></html>`;
    const out = tableFromClipboard(html, "")!;
    expect(out).toContain('<td style="background-color:#ffff00">Team</td>');
    expect(out).toContain("<b>Pts</b>");
    expect(out).toContain('colspan="2"');
    expect(out).toContain("Total<br>row");
    expect(out).not.toMatch(/xl6|mso|class|height/);
    expect(sanitizeSiteHtml(out)).toContain("<table>");
  });
  it("keeps header cells from Word or Docs tables", () => {
    expect(tableFromClipboard("<table><tr><th>Name</th><th>Role</th></tr><tr><td>Ann</td><td>Chair</td></tr></table>", "")).toContain("<th>Name</th>");
  });
  it("turns tab-separated text into a table and pads short rows", () => {
    const out = tableFromClipboard("", "Name\tRole\nAnn\tChair\nBob\n")!;
    expect((out.match(/<tr>/g) ?? []).length).toBe(3);
    expect(out).toContain("<td>Ann</td><td>Chair</td>");
    expect(out).toContain("<td>Bob</td><td><br></td>");
  });
  it("ignores ordinary text and escapes markup", () => {
    expect(tableFromClipboard("<p>hello</p>", "hello world")).toBeNull();
    expect(tableFromClipboard("", "a<script>\tb")).toContain("a&lt;script&gt;");
  });
});
