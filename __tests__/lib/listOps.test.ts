// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { inListOfKind, makeList } from "@/lib/public/listOps";
import { FONT_SIZES } from "@/lib/public/textStyle";

describe("listOps", () => {
  it("turns paragraphs into a bulleted list", () => {
    document.body.innerHTML = "<div id='e'><p>a</p><p>b</p></div>";
    const e = document.getElementById("e")!;
    const r = document.createRange(); r.selectNodeContents(e);
    expect(makeList(r, e, false)).toBe(true);
    expect(e.innerHTML).toBe("<ul><li>a</li><li>b</li></ul>");
    expect(inListOfKind(e.querySelector("li")!.firstChild, e, false)).toBe(true);
    expect(inListOfKind(e.querySelector("li")!.firstChild, e, true)).toBe(false);
  });
  it("lists loose text on the caret line only", () => {
    document.body.innerHTML = "<div id='e'>first<br>second<br>third</div>";
    const e = document.getElementById("e")!;
    const r = document.createRange(); r.setStart(e.childNodes[2], 2); r.collapse(true);
    makeList(r, e, true);
    expect(e.querySelector("ol li")!.textContent).toBe("second");
  });
  it("offers very large sizes", () => { expect(Math.max(...FONT_SIZES)).toBeGreaterThanOrEqual(96); });
});
