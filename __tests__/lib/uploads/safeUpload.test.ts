import { describe, it, expect } from "vitest";
import { safeCategory, safeStem, sniffPublicFile, extensionFor } from "@/lib/uploads/safeUpload";

const bytes = (...b: number[]) => new Uint8Array([...b, ...new Array(Math.max(0, 16 - b.length)).fill(0)]);

describe("sniffPublicFile", () => {
  it("recognises real images and PDFs", () => {
    expect(sniffPublicFile(bytes(0xff, 0xd8, 0xff, 0xe0))).toBe("image/jpeg");
    expect(sniffPublicFile(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a))).toBe("image/png");
    expect(sniffPublicFile(bytes(0x47, 0x49, 0x46, 0x38, 0x39, 0x61))).toBe("image/gif");
    expect(sniffPublicFile(bytes(0x25, 0x50, 0x44, 0x46, 0x2d, 0x31))).toBe("application/pdf");
    expect(sniffPublicFile(new Uint8Array([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]))).toBe("image/webp");
  });
  it("refuses SVG, HTML and scripts whatever they claim to be", () => {
    const enc = (t: string) => new TextEncoder().encode(t.padEnd(16, " "));
    expect(sniffPublicFile(enc("<svg xmlns='http://www.w3.org/2000/svg'><script>1</script></svg>"))).toBeNull();
    expect(sniffPublicFile(enc("<html><script>alert(1)</script>"))).toBeNull();
    expect(sniffPublicFile(new Uint8Array(4))).toBeNull();
  });
  it("gives the extension from the real type", () => {
    expect(extensionFor("image/jpeg")).toBe("jpg");
    expect(extensionFor("application/pdf")).toBe("pdf");
  });
});

describe("safeCategory", () => {
  it("accepts plain nested folders and the default", () => {
    expect(safeCategory("clubs/abc-1/partners")).toEqual(["clubs", "abc-1", "partners"]);
    expect(safeCategory("home-gallery/platform")).toEqual(["home-gallery", "platform"]);
    expect(safeCategory("")).toEqual(["clubs"]);
    expect(safeCategory(null)).toEqual(["clubs"]);
  });
  it("refuses anything that could leave the uploads folder", () => {
    for (const bad of ["../x", "clubs/../../etc", "..", "a/./b", "C:/win", "clubs/%2e%2e", "a b", "clubs/.hidden", "a/b/c/d/e/f/g"]) {
      expect(safeCategory(bad), bad).toBeNull();
    }
  });
  it("treats backslashes as separators, so they cannot hide a climb", () => {
    expect(safeCategory("clubs\\..\\x")).toBeNull();
  });
});

describe("safeStem", () => {
  it("keeps names readable and URL-safe", () => {
    expect(safeStem("My Logo (final).PNG")).toBe("My_Logo_final");
    expect(safeStem("....")).toBe("file");
  });
});
