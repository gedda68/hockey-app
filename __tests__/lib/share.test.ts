import { describe, it, expect, vi } from "vitest";
import { eventText, scoreText, shareLink } from "@/lib/share";

describe("share wording", () => {
  it("words a score with its state", () => {
    expect(scoreText({ home: "Cats", away: "Dogs", homeScore: 3, awayScore: 2, status: "Final" })).toBe("Cats 3–2 Dogs, Full time");
    expect(scoreText({ home: "Cats", away: "Dogs", homeScore: 1, awayScore: 1, status: "Live" })).toBe("Cats 1–1 Dogs, Live");
    expect(scoreText({ home: "Cats", away: "Dogs", homeScore: 2, awayScore: 2, status: "Final", disputed: true })).toMatch(/under review/);
    expect(scoreText({ home: "Cats", away: "Dogs" })).toBe("Cats v Dogs");
  });
  it("words an event", () => expect(eventText({ name: "Gala Day", when: "Sat 6 Jun", where: "Pitch 1" })).toBe("Gala Day · Sat 6 Jun · Pitch 1"));
});

describe("shareLink", () => {
  const clip = () => ({ writeText: vi.fn().mockResolvedValue(undefined) });
  it("uses the share sheet when there is one", async () => {
    const share = vi.fn().mockResolvedValue(undefined);
    expect(await shareLink({ title: "t", url: "https://x/y" }, { share, clipboard: clip() } as never)).toBe("shared");
    expect(share).toHaveBeenCalledWith({ title: "t", text: undefined, url: "https://x/y" });
  });
  it("treats a closed share sheet as cancelled, not an error", async () => {
    const share = vi.fn().mockRejectedValue(Object.assign(new Error("x"), { name: "AbortError" }));
    expect(await shareLink({ title: "t", url: "u" }, { share, clipboard: clip() } as never)).toBe("cancelled");
  });
  it("copies the words and link otherwise", async () => {
    const c = clip();
    expect(await shareLink({ title: "t", text: "Cats 3–2 Dogs", url: "https://x" }, { clipboard: c } as never)).toBe("copied");
    expect(c.writeText).toHaveBeenCalledWith("Cats 3–2 Dogs https://x");
  });
  it("fails quietly when nothing works", async () => {
    expect(await shareLink({ title: "t", url: "u" }, { clipboard: { writeText: vi.fn().mockRejectedValue(new Error("no")) } } as never)).toBe("failed");
    expect(await shareLink({ title: "t", url: "u" }, null)).toBe("failed");
  });
});
