import { renderToStaticMarkup } from "react-dom/server";
import axe from "axe-core";
import { describe, expect, it } from "vitest";
import { DownloadLink, PrintButton, ReportHeader, ReportNotes, ReportSection, ReportTile, ReportTiles } from "@/components/admin/ReportKit";

async function violations(node: React.ReactElement): Promise<string[]> {
  document.body.innerHTML = `<main>${renderToStaticMarkup(node)}</main>`;
  const r = await axe.run(document.body, { rules: { "color-contrast": { enabled: false }, region: { enabled: false } }, runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "best-practice"] } });
  return r.violations.map((v) => `${v.id}: ${v.help}`);
}

describe("standard report pieces", () => {
  it("heading with organisation and period, tiles, a section and notes", async () => {
    const page = (
      <div>
        <ReportHeader title="Sponsor reports" organisation="Northside HC" period="2026-01-01 to 2026-03-31"><DownloadLink href="/x.csv">Spreadsheet</DownloadLink><PrintButton /></ReportHeader>
        <ReportTiles><ReportTile label="Billed" value="$1,000.00" note="after discounts" /><ReportTile label="Overdue" value="$0.00" tone="bad" /></ReportTiles>
        <ReportSection title="By sponsor"><p>None yet</p></ReportSection>
        <ReportNotes>Figures are as at today.</ReportNotes>
      </div>
    );
    expect(await violations(page)).toEqual([]);
    const html = renderToStaticMarkup(page);
    expect(html).toContain("Northside HC: 2026-01-01 to 2026-03-31");
    expect(html).toContain("Northside HC, Sponsor reports, 2026-01-01 to 2026-03-31"); // the line that heads a printed copy
  });
});
