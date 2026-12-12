// @vitest-environment node
import { vi, describe, it, expect } from "vitest";
import { runChatRetention } from "@/lib/chat/retention";

describe("chat retention", () => {
  it("deletes expired messages and pictures, unsent pictures after a day, resolved reports after the retention period, and chat alerts; never open reports", async () => {
    const calls: Record<string, unknown[]> = {};
    const db = { collection: (n: string) => ({ deleteMany: vi.fn(async (f: unknown) => { (calls[n] ??= []).push(f); return { deletedCount: 2 }; }) }) } as never;
    const now = new Date("2026-12-12T00:00:00.000Z");
    const r = await runChatRetention(db, now);
    expect(r).toEqual({ messages: 2, pictures: 2, unsentPictures: 2, reports: 2, alerts: 2 });
    expect(calls.chat_messages[0]).toEqual({ expiresAt: { $lte: now.toISOString() } });
    expect(calls.chat_attachments).toContainEqual({ linked: { $ne: true }, createdAt: { $lte: "2026-12-11T00:00:00.000Z" } });
    const rep = calls.chat_reports[0] as { status: { $in: string[] }; resolvedAt: { $lte: string } };
    expect(rep.status.$in).not.toContain("open");
    expect(rep.resolvedAt.$lte).toBe("2025-12-12T00:00:00.000Z");
    expect(calls.member_notifications[0]).toMatchObject({ source: "chat" });
  });
});
