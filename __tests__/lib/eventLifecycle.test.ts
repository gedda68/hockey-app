import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { completePastEvents, startOfBrisbaneDay } from "@/lib/events/autoComplete";

describe("startOfBrisbaneDay", () => {
  it("is midnight Brisbane (UTC+10) for the current Brisbane day", () => {
    // 2026-12-03 10:59 Brisbane = 00:59 UTC
    expect(startOfBrisbaneDay(new Date("2026-12-03T00:59:00Z")).toISOString()).toBe("2026-12-02T14:00:00.000Z");
    // 2026-12-03 23:30 Brisbane is still the 3rd
    expect(startOfBrisbaneDay(new Date("2026-12-03T13:30:00Z")).toISOString()).toBe("2026-12-02T14:00:00.000Z");
    // just after midnight on the 4th
    expect(startOfBrisbaneDay(new Date("2026-12-03T14:05:00Z")).toISOString()).toBe("2026-12-03T14:00:00.000Z");
  });
});

describe("completePastEvents", () => {
  it("completes scheduled events whose last day is before today", async () => {
    const updateMany = vi.fn().mockResolvedValue({ modifiedCount: 2 });
    const db = { collection: () => ({ updateMany }) } as never;
    const now = new Date("2026-12-03T00:59:00Z");
    expect(await completePastEvents(db, now)).toBe(2);
    const [filter, update] = updateMany.mock.calls[0];
    expect(filter.status).toBe("scheduled");
    expect(filter.$expr.$lt[1].toISOString()).toBe("2026-12-02T14:00:00.000Z");
    expect(update.$set.status).toBe("completed");
  });
  it("never throws", async () => {
    const db = { collection: () => ({ updateMany: () => Promise.reject(new Error("x")) }) } as never;
    vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await completePastEvents(db)).toBe(0);
  });
});

describe("event form after saving", () => {
  const src = readFileSync("components/admin/events/EventCreateEditForm.tsx", "utf8");
  it("offers Edit, Postpone and Cancel once saved, and shows save errors", () => {
    expect(src).toContain(">Edit</button>");
    expect(src).toContain(">Postpone</button>");
    expect(src).toContain(">Cancel event</button>");
    expect(src).toContain("Not saved:");
  });
  it("keeps updating the same event after the first save", () => {
    expect(src).toContain("const existingId = saved?.id ?? event?.id;");
  });
});

describe("event routes", () => {
  it("fill the club's real id and name on create, and move postponed events to the new date", () => {
    const post = readFileSync("app/api/admin/events/route.ts", "utf8");
    expect(post).toContain("completePastEvents");
    expect(post).toContain('db.collection("clubs").findOne');
    const put = readFileSync("app/api/admin/events/[id]/route.ts", "utf8");
    expect(put).toContain("originalStartDate");
  });
});

describe("event form action bar", () => {
  it("sits above the fixed partners bar so the buttons are visible", () => {
    const src = readFileSync("components/admin/events/EventCreateEditForm.tsx", "utf8");
    expect(src).toContain("fixed bottom-0 inset-x-0 md:left-64 z-[1000]");
  });
});

describe("admin events list and public hero", () => {
  it("re-fetches when the scope arrives and offers Postpone / Cancel per row", () => {
    const list = readFileSync("components/admin/events/EventsAdminClient.tsx", "utf8");
    expect(list).toContain("[paramKey]");
    expect(list).toContain("EventLifecycleDialog");
    const card = readFileSync("components/admin/events/EventCard.tsx", "utf8");
    expect(card).toContain("Postpone");
    expect(card).toContain("onCancelEvent");
  });
  it("puts the map in the event header on wide layouts", () => {
    const page = readFileSync("app/(website)/competitions/events/[slug]/page.tsx", "utf8");
    expect(page).toContain("hidden @xl:block w-[22rem] shrink-0");
    expect(page).toContain("@xl:hidden");
  });
});

describe("admin event route", () => {
  it("has a GET so the edit page can load an event (was HTTP 405)", () => {
    const src = readFileSync("app/api/admin/events/[id]/route.ts", "utf8");
    expect(src).toContain("export async function GET");
  });
});

describe("event page container queries", () => {
  it("declares the containers the hero and details map rely on", () => {
    const page = readFileSync("app/(website)/competitions/events/[slug]/page.tsx", "utf8");
    expect(page).toContain('className="@container relative w-full overflow-hidden"');
    expect(page).toContain('"@container max-w-4xl');
  });
});

describe("news article page", () => {
  it("is a server page, so it uses the server-side sanitiser", () => {
    const src = readFileSync("app/(website)/news/[articleId]/page.tsx", "utf8");
    expect(src).toContain("lib/utils/sanitizeServer");
    expect(src).not.toContain("lib/utils/sanitize\"");
  });
});
