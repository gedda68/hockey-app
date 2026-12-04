import { describe, expect, it } from "vitest";
import { renderToStaticMarkup } from "react-dom/server";
import PageSections from "@/components/clubs/PageSections";

const sections = [
  { id: "club-history", label: "Club History", heading: "CHC History", html: "<p>Since 1950</p>" },
  { id: "honour", label: "Honour Board", heading: "", html: "<p>Names</p>" },
];
const render = (defaultSection: string) =>
  renderToStaticMarkup(<PageSections title="About Commercial Hockey Club" mainLabel="About" main="<p>Main</p>" sections={sections} defaultSection={defaultSection} />);

describe("banner heading", () => {
  it("shows the page heading for the main content", () => {
    expect(render("")).toContain("<h1 class=\"text-3xl font-black\">About Commercial Hockey Club</h1>");
  });
  it("shows the button's own heading when set", () => {
    const html = render("club-history");
    expect(html).toContain(">CHC History</h1>");
    expect(html).not.toContain("About Commercial Hockey Club</h1>");
  });
  it("falls back to the button name, never the page heading", () => {
    expect(render("honour")).toContain(">Honour Board</h1>");
  });
});
