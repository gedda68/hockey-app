import { describe, expect, it } from "vitest";
import { cleanSections } from "@/lib/public/clubSiteMenu";
import { videoHtml } from "@/lib/public/videoEmbed";
import { sanitizeSiteHtml } from "@/lib/utils/sanitizeServer";

describe("page sections", () => {
  it("keeps labelled sections, makes unique ids, caps at 8 and sanitises", () => {
    const r = cleanSections([{ label: "History", html: "<p>x</p><script>1</script>" }, { label: "History", html: "" }, { label: "  ", html: "no label" }, "bad"], sanitizeSiteHtml);
    expect(r.map((s) => s.id)).toEqual(["history", "history-2"]);
    expect(r[0].html).toBe("<p>x</p>");
    expect(cleanSections(Array.from({ length: 12 }, (_, i) => ({ label: `L${i}` }))).length).toBe(8);
    expect(cleanSections("nope")).toEqual([]);
    expect(cleanSections([{ label: "History", heading: "  CHC   History ", html: "" }])[0].heading).toBe("  CHC   History ".trim());
    expect(cleanSections([{ label: "A" }])[0].heading).toBe("");
  });
});

describe("video embeds", () => {
  it("builds privacy-friendly YouTube and Vimeo embeds and direct video tags", () => {
    expect(videoHtml("https://www.youtube.com/watch?v=dQw4w9WgXcQ")).toContain("youtube-nocookie.com/embed/dQw4w9WgXcQ");
    expect(videoHtml("https://youtu.be/dQw4w9WgXcQ")).toContain("embed/dQw4w9WgXcQ");
    expect(videoHtml("https://vimeo.com/123456")).toContain("player.vimeo.com/video/123456");
    expect(videoHtml("https://example.com/a.mp4")).toContain("<video controls");
  });
  it("rejects other sites and non-https", () => {
    expect(videoHtml("http://youtu.be/dQw4w9WgXcQ")).toBeNull();
    expect(videoHtml("https://evil.example/watch?v=dQw4w9WgXcQ")).toBeNull();
    expect(videoHtml("javascript:alert(1)")).toBeNull();
  });
  it("sanitiser keeps trusted embeds and videos but drops other iframes", () => {
    expect(sanitizeSiteHtml('<iframe src="https://www.youtube-nocookie.com/embed/dQw4w9WgXcQ"></iframe>')).toContain("youtube-nocookie.com");
    expect(sanitizeSiteHtml('<iframe src="https://evil.example/x"></iframe>')).not.toContain("iframe");
    expect(sanitizeSiteHtml('<video controls src="https://example.com/a.mp4" onplay="x()"></video>')).toBe('<video controls src="https://example.com/a.mp4"></video>');
    expect(sanitizeSiteHtml('<video src="javascript:alert(1)"></video>')).not.toContain("javascript");
  });
});

import { cleanMainLabel } from "@/lib/public/clubSiteMenu";
describe("cleanMainLabel", () => {
  it("trims, collapses spaces, limits length and ignores non-strings", () => {
    expect(cleanMainLabel("  Welcome   home ")).toBe("Welcome home");
    expect(cleanMainLabel("x".repeat(50))).toHaveLength(30);
    expect(cleanMainLabel(5)).toBe("");
  });
});

import { cleanPageIds, onShopPage } from "@/lib/shop/rules";
describe("shop items on website pages", () => {
  it("items with no choice show on every page; chosen ones only where ticked", () => {
    expect(onShopPage({}, "main")).toBe(true);
    expect(onShopPage({ pageIds: ["sec-1"] }, "main")).toBe(false);
    expect(onShopPage({ pageIds: ["sec-1"] }, "sec-1")).toBe(true);
    expect(onShopPage({ pageIds: [] }, "main")).toBe(false);
  });
  it("tidies the id list", () => {
    expect(cleanPageIds(undefined)).toBeNull();
    expect(cleanPageIds(["a", "a", " b ", 5, ""])).toEqual(["a", "b"]);
  });
});
