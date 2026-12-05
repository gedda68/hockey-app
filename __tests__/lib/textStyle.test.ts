// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { FONT_FAMILIES, pillHtml, readableOn, styledSpan } from "@/lib/public/textStyle";
import { sanitizeSiteHtml } from "@/lib/utils/sanitizeServer";

describe("text style", () => {
  it("wraps text with only allow-listed font, size and colour", () => {
    const f = FONT_FAMILIES.find((x) => x.label === "Georgia")!.value;
    const out = styledSpan("hi", { fontFamily: f, fontSize: 24, color: "#DC2626" });
    expect(out).toContain("font-size:24px");
    expect(out).toContain("color:#dc2626");
    expect(out).toContain("font-family:Georgia");
    expect(styledSpan("hi", { fontFamily: "evil;x", fontSize: 13, color: "red" })).toBe("hi");
  });
  it("builds pills and picks readable text", () => {
    expect(pillHtml("New", "#16a34a", "#ffffff")).toContain("border-radius:9999px");
    expect(pillHtml("", "#16a34a", "#fff")).toBeNull();
    expect(readableOn("#ffffff")).toBe("#0f172a");
    expect(readableOn("#0f172a")).toBe("#ffffff");
  });
  it("sanitiser keeps fonts, pills and cell colours and drops anything else", () => {
    const pill = sanitizeSiteHtml(pillHtml("New", "#16a34a", "#ffffff")!);
    expect(pill).toContain("border-radius:9999px");
    expect(pill).toContain("background-color:#16a34a");
    expect(pill).toContain("padding:2px 12px");
    expect(sanitizeSiteHtml(styledSpan("x", { fontFamily: FONT_FAMILIES.find((x) => x.label === "Trebuchet")!.value, fontSize: 18 }))).toContain("font-family:");
    expect(sanitizeSiteHtml('<table><tbody><tr><td style="background-color:#fee2e2;color:#dc2626">x</td></tr></tbody></table>')).toContain("background-color:#fee2e2");
    expect(sanitizeSiteHtml('<span style="font-family:url(http://x/a);position:fixed;display:block">x</span>')).not.toMatch(/url|position|display/);
  });
});


import { applyTextStyle } from "@/lib/public/textStyle";
describe("styling a selection in place", () => {
  function select(html: string, from: number, to: number) {
    document.body.innerHTML = `<div id="e">${html}</div>`;
    const text = document.getElementById("e")!.firstChild as Text;
    const r = document.createRange();
    r.setStart(text, from); r.setEnd(text, to);
    return r;
  }
  it("wraps the selection, returns a range over it, and reuses the span for the next change", () => {
    const out = applyTextStyle(select("Hello world", 0, 5), { fontSize: 24 })!;
    expect(out.toString()).toBe("Hello");
    const span = document.querySelector("#e span") as HTMLElement;
    expect(span.style.fontSize).toBe("24px");
    expect(document.getElementById("e")!.textContent).toBe("Hello world");
    applyTextStyle(out, { color: "#dc2626" });
    expect(document.querySelectorAll("#e span").length).toBe(1);
    expect(span.style.fontSize).toBe("24px");
    expect(span.style.color).not.toBe("");
  });
  it("does nothing for an empty selection", () => {
    expect(applyTextStyle(select("Hello", 2, 2), { fontSize: 24 })).toBeNull();
  });
  it("styles a selection across paragraphs, headings and links without breaking them", () => {
    document.body.innerHTML = '<div id="e"><h2>Title</h2><p>One <a href="https://x.org">link</a> two</p><p>Three</p></div>';
    const e = document.getElementById("e")!;
    const r = document.createRange();
    r.setStart(e.querySelector("h2")!.firstChild!, 2);
    r.setEnd(e.querySelectorAll("p")[1].firstChild!, 3);
    applyTextStyle(r, { fontSize: 32 });
    expect(e.querySelectorAll("h2,p,a").length).toBe(4);
    expect(e.querySelector("a")!.textContent).toBe("link");
    expect(e.textContent).toBe("TitleOne link twoThree");
    const sized = Array.from(e.querySelectorAll<HTMLElement>("span")).map((x) => x.textContent);
    expect(sized.join("|")).toContain("tle");
    expect(sized.join("|")).toContain("One");
    expect(sized.join("|")).toContain("Thr");
    expect(sized.join("|")).not.toContain("Title");
  });
  it("replaces an earlier size inside the selection", () => {
    document.body.innerHTML = '<div id="e"><span style="font-size: 12px">small</span> text</div>';
    const e = document.getElementById("e")!;
    const r = document.createRange();
    r.selectNodeContents(e);
    applyTextStyle(r, { fontSize: 20 });
    expect(Array.from(e.querySelectorAll<HTMLElement>("span")).every((x) => x.style.fontSize === "20px")).toBe(true);
  });
});

import { usesWebFonts } from "@/lib/public/textStyle";
describe("fonts", () => {
  it("offers Aptos and web fonts, and detects when a page needs the web font stylesheet", () => {
    expect(FONT_FAMILIES.some((f) => f.label === "Aptos")).toBe(true);
    expect(usesWebFonts('<span style="font-family:Poppins, Arial, sans-serif">x</span>')).toBe(true);
    expect(usesWebFonts('<span style="font-family:Georgia, serif">x</span>')).toBe(false);
  });
  it("sanitiser keeps every offered font", () => {
    for (const f of FONT_FAMILIES.filter((x) => x.value)) expect(sanitizeSiteHtml(styledSpan("x", { fontFamily: f.value }))).toContain("font-family");
  });
});

describe("styling a selected table", () => {
  it("styles every cell and keeps the table", () => {
    document.body.innerHTML = '<div id="e"><table><tbody><tr><th>A</th><th>B</th></tr><tr><td>1</td><td><span style="font-size: 12px">2</span></td></tr></tbody></table></div>';
    const table = document.querySelector("table")!;
    const r = document.createRange();
    r.selectNodeContents(table);
    const out = applyTextStyle(r, { fontSize: 20, color: "#dc2626" });
    expect(out).not.toBeNull();
    expect(document.querySelectorAll("table").length).toBe(1);
    const cells = Array.from(document.querySelectorAll("td,th")) as HTMLElement[];
    expect(cells.every((c) => c.style.fontSize === "20px")).toBe(true);
    expect((document.querySelector("td span") as HTMLElement).style.fontSize).toBe("");
  });
  it("selecting across two cells styles just those cells", () => {
    document.body.innerHTML = '<div id="e"><table><tbody><tr><td>a</td><td>b</td><td>c</td></tr></tbody></table></div>';
    const tds = document.querySelectorAll("td");
    const r = document.createRange();
    r.setStart(tds[0].firstChild!, 0); r.setEnd(tds[1].firstChild!, 1);
    applyTextStyle(r, { fontSize: 24 });
    expect((tds[0] as HTMLElement).style.fontSize).toBe("24px");
    expect((tds[1] as HTMLElement).style.fontSize).toBe("24px");
    expect((tds[2] as HTMLElement).style.fontSize).toBe("");
  });
});

import { describeText } from "@/lib/public/textStyle";
describe("describing the selected text", () => {
  it("reports the listed font and size, or the default", () => {
    document.body.innerHTML = '<p id="a" style="font-family: Georgia, serif; font-size: 24px">x</p><p id="b" style="font-size: 17px">y</p>';
    expect(describeText(document.getElementById("a")!)).toEqual({ family: FONT_FAMILIES.find((f) => f.label === "Georgia")!.value, size: 24 });
    expect(describeText(document.getElementById("b")!).size).toBe(17);
  });
});
