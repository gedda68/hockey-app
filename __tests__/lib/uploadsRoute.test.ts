import { describe, expect, it } from "vitest";
import { resolveUpload } from "@/lib/uploads/publicUpload";

describe("resolveUpload", () => {
  it("accepts news and event files", () => {
    expect(resolveUpload(["news", "a-1.jpg"])).toMatch(/public[\\/]uploads[\\/]news[\\/]a-1\.jpg$/);
    expect(resolveUpload(["events", "documents", "x.pdf"])).not.toBeNull();
  });
  it("rejects other folders, traversal and unknown types", () => {
    expect(resolveUpload(["players", "a.jpg"])).toBeNull();
    expect(resolveUpload(["news", "..", "..", "secret.jpg"])).toBeNull();
    expect(resolveUpload(["news", "a.exe"])).toBeNull();
    expect(resolveUpload(["news"])).toBeNull();
  });
});
