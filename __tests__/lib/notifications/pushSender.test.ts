import { describe, it, expect } from "vitest";
import { pushPayload, pushConfigured } from "@/lib/notifications/senders/push";
import { CHANNELS, mergePrefs, defaultPrefs } from "@/lib/notifications/prefs";
import { liveChannels } from "@/lib/notifications/channels";

describe("push payload", () => {
  it("shows the real title and text for ordinary categories", () => {
    expect(pushPayload({ title: "Match tomorrow", message: "U14 v Wests, 9am at Field 2", category: "matches", link: "/admin/dashboard" })).toMatchObject({ title: "Match tomorrow", body: "U14 v Wests, 9am at Field 2", url: "/admin/dashboard" });
  });
  it("keeps fees, approvals and membership off the lock screen", () => {
    for (const category of ["fees", "approvals", "membership"]) {
      const p = pushPayload({ title: "Your fee of $120 is overdue", message: "Pay now", category });
      expect(p.title).toBe("You have a new notification");
      expect(JSON.stringify(p)).not.toMatch(/\$120|overdue|Pay/);
    }
  });
  it("only opens links inside the app", () => {
    expect(pushPayload({ title: "x", message: "y", category: "matches", link: "https://evil.example/phish" }).url).toBe("/admin/notifications");
  });
  it("trims long text", () => { expect(pushPayload({ title: "t", message: "m".repeat(500), category: "events" }).body.length).toBe(160); });
});

describe("push as a channel", () => {
  it("is a known channel, off by default, and kept when stored preferences predate it", () => {
    expect(CHANNELS).toContain("push");
    expect(defaultPrefs().categories.matches.push).toBe(false);
    expect(mergePrefs({ categories: { matches: { inApp: true, email: true } } }).categories.matches).toMatchObject({ email: true, push: false });
  });
  it("only counts as live once the VAPID keys are set", () => {
    const keep = { pub: process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY, priv: process.env.VAPID_PRIVATE_KEY };
    delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY; delete process.env.VAPID_PRIVATE_KEY;
    expect(pushConfigured()).toBe(false); expect(liveChannels()).not.toContain("push");
    process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "pub"; process.env.VAPID_PRIVATE_KEY = "priv";
    expect(pushConfigured()).toBe(true); expect(liveChannels()).toContain("push");
    if (keep.pub === undefined) delete process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY; else process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = keep.pub;
    if (keep.priv === undefined) delete process.env.VAPID_PRIVATE_KEY; else process.env.VAPID_PRIVATE_KEY = keep.priv;
  });
});
