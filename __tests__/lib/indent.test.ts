// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { blocksInRange, indentBlock, indentLevel, inListItem } from "@/lib/public/indent";
import { sanitizeSiteHtml } from "@/lib/utils/sanitizeServer";
import { LIST_STYLE } from "@/components/clubs/ClubRichText";

describe("indent", () => {
  it("moves a paragraph right in steps, back left, and clears at level 0", () => {
    document.body.innerHTML = "<p id='p'>x</p>";
    const p = document.getElementById("p")!;
    expect(indentBlock(p, 1)).toBe(1);
    expect(p.style.marginLeft).toBe("32px");
    expect(indentBlock(p, 1)).toBe(2);
    expect(indentLevel(p)).toBe(2);
    indentBlock(p, -1); indentBlock(p, -1);
    expect(p.hasAttribute("style")).toBe(false);
    expect(indentBlock(p, -1)).toBe(0);
    for (let i = 0; i < 12; i++) indentBlock(p, 1);
    expect(indentLevel(p)).toBe(8);
  });
  it("finds the paragraphs a selection touches, skipping list items and table cells", () => {
    document.body.innerHTML = "<div id='e'><p>one</p><h2>two</h2><ul><li>item</li></ul><table><tr><td><p>cell</p></td></tr></table><p>three</p></div>";
    const e = document.getElementById("e")!;
    const r = document.createRange(); r.selectNodeContents(e);
    expect(blocksInRange(r, e).map((b) => b.textContent)).toEqual(["one", "two", "three"]);
    expect(inListItem(e.querySelector("li")!.firstChild, e)).toBe(true);
    expect(inListItem(e.querySelector("p")!.firstChild, e)).toBe(false);
  });
  it("sanitiser keeps indents and nested lists", () => {
    const out = sanitizeSiteHtml('<p style="margin-left: 64px">x</p><ul><li>a<ul><li>b<ol><li>c</li></ol></li></ul></li></ul>');
    expect(out).toContain("margin-left:64px");
    expect(out).toContain("<ul><li>b<ol><li>c</li></ol></li></ul>");
    expect(sanitizeSiteHtml('<p style="margin-left: 9999px">x</p>')).not.toContain("margin-left");
  });
  it("styles a different marker at each level", () => {
    expect(LIST_STYLE).toContain("[&_ul_ul]:list-[circle]");
    expect(LIST_STYLE).toContain("[&_ol_ol]:list-[lower-alpha]");
  });
});
