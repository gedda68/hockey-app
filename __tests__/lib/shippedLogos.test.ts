import { describe, expect, it } from "vitest";
import { associationLogoUrls } from "@/lib/brand/logoCandidates";
import { onlyShippedLogos } from "@/lib/public/portalFrame";

describe("only try logo files that exist", () => {
  const shipped = new Set(["bha.jpeg", "ha.jpg", "hq.jpg"]);
  it("keeps just the real file for a shipped logo", () => {
    expect(onlyShippedLogos(associationLogoUrls("bha"), shipped)).toEqual(["/icons/associations/bha.jpeg"]);
    expect(onlyShippedLogos(associationLogoUrls("hq"), shipped)).toEqual(["/icons/associations/hq.jpg"]);
  });
  it("always keeps a saved logo, ahead of the shipped one", () => {
    expect(onlyShippedLogos(associationLogoUrls("ha", "https://x.test/l.png"), shipped)).toEqual(["https://x.test/l.png", "/icons/associations/ha.jpg"]);
  });
  it("leaves nothing to fetch when no file exists, so initials show", () => {
    expect(onlyShippedLogos(associationLogoUrls("zzz"), shipped)).toEqual([]);
  });
  it("tries everything when the folder can't be read", () => {
    expect(onlyShippedLogos(associationLogoUrls("bha"), null)).toHaveLength(6);
  });
});
