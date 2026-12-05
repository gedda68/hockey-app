// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { buildTable, hasHeader, hasSubHeader, neighbourCell, toggleHeader, toggleSubHeader } from "@/lib/public/tableOps";

const make = (html: string) => { document.body.innerHTML = html; return document.querySelector("table") as HTMLTableElement; };
const txt = (c: HTMLTableCellElement | null) => c?.textContent ?? null;

describe("table keyboard navigation", () => {
  it("Tab order runs across then down; arrows follow the grid", () => {
    const t = make("<table><tr><td>a</td><td>b</td></tr><tr><td>c</td><td>d</td></tr></table>");
    const a = t.rows[0].cells[0];
    expect(txt(neighbourCell(a, "next"))).toBe("b");
    expect(txt(neighbourCell(t.rows[0].cells[1], "next"))).toBe("c");
    expect(txt(neighbourCell(t.rows[1].cells[0], "prev"))).toBe("b");
    expect(neighbourCell(a, "prev")).toBeNull();
    expect(txt(neighbourCell(a, "down"))).toBe("c");
    expect(txt(neighbourCell(t.rows[1].cells[1], "up"))).toBe("b");
    expect(txt(neighbourCell(a, "right"))).toBe("b");
    expect(neighbourCell(a, "left")).toBeNull();
    expect(neighbourCell(t.rows[1].cells[1], "down")).toBeNull();
  });
  it("copes with merged cells", () => {
    const t = make("<table><tr><td colspan='2'>wide</td></tr><tr><td>x</td><td>y</td></tr></table>");
    const wide = t.rows[0].cells[0];
    expect(txt(neighbourCell(wide, "down"))).toBe("x");
    expect(txt(neighbourCell(t.rows[1].cells[1], "up"))).toBe("wide");
  });
});

describe("sub-header row", () => {
  it("needs a header row, toggles the second row, and clears with the header", () => {
    const t = make(buildTable(3, 2, false));
    expect(toggleSubHeader(t)).toBe(false);
    toggleHeader(t);
    expect(hasHeader(t)).toBe(true);
    expect(toggleSubHeader(t)).toBe(true);
    expect(hasSubHeader(t)).toBe(true);
    expect(Array.from(t.rows[1].cells).every((c) => c.tagName === "TH")).toBe(true);
    toggleSubHeader(t);
    expect(hasSubHeader(t)).toBe(false);
    toggleSubHeader(t);
    toggleHeader(t);
    expect(hasHeader(t)).toBe(false);
    expect(Array.from(t.rows[1].cells).every((c) => c.tagName === "TD")).toBe(true);
  });
});
