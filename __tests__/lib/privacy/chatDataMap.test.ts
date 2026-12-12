import { describe, it, expect } from "vitest";
import { mapped, sourceByCollection, filterFor } from "@/lib/privacy/dataMap";

describe("chat and follow data in the privacy map", () => {
  it("covers every collection that holds a person's chat or follow data", () => {
    for (const c of ["chat_members", "chat_messages", "chat_attachments", "chat_reports", "member_follows"]) expect(mapped().has(c)).toBe(true);
  });
  it("finds a person's messages by sender and removes them on erasure, after a person has looked at an export", () => {
    const s = sourceByCollection("chat_messages")!;
    expect(filterFor(s, ["M1"])).toEqual({ senderId: "M1" });
    expect(s.onErasure).toBe("delete");
    expect(s.export).toBe("review");
    expect(s.stripFromExport).toContain("sealed");
  });
  it("never exports raw picture bytes", () => {
    expect(sourceByCollection("chat_attachments")!.stripFromExport).toContain("data");
  });
});
