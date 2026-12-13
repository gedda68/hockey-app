import { describe, it, expect } from "vitest";
import { buildHome, isEmptyHome } from "@/lib/home/personal";
import type { FamilyView, PersonView } from "@/lib/family/account";
import type { ComingUpItem } from "@/lib/comingUp/build";

const now = new Date("2026-12-13T00:00:00Z");
const person = (o: Partial<PersonView>): PersonView => ({ memberId: "m", name: "Pat Lee", age: 40, isMinor: false, isMe: false, mainClub: "City HC", status: "Active", alsoPlaysFor: [], teams: [], owingCents: 0, nextMatch: null, waiting: [], ...o });
const fam = (people: PersonView[]): FamilyView => ({ people, owingCents: people.reduce((s, p) => s + p.owingCents, 0), waitingCount: people.reduce((s, p) => s + p.waiting.length, 0) });
const game = (at: string, title = "U12 A"): ComingUpItem => ({ id: `match:f1:t1`, kind: "match", title, detail: "", at, link: "/admin/dashboard" });

describe("personal home", () => {
  const family = fam([
    person({ memberId: "me", isMe: true, name: "Pat Lee", owingCents: 5000, nextMatch: { start: "2026-12-20T00:00:00Z", teamName: "Masters" }, waiting: [{ kind: "fee", text: "Pay the release fee", link: "/admin/my-fees" }] }),
    person({ memberId: "k1", name: "Sam Lee", age: 14, isMinor: true, owingCents: 2500, nextMatch: { start: "2026-12-15T09:00:00Z", teamName: "U14 B" }, waiting: [{ kind: "approval", text: "1 role waiting for your approval", link: "/admin/guardian-approvals" }] }),
    person({ memberId: "k2", name: "Jo Lee", age: 9, isMinor: true }),
  ]);

  it("finds the next game across the whole family and names the child", () => {
    const h = buildHome({ family, now });
    expect(h.nextGame).toMatchObject({ start: "2026-12-15T09:00:00Z", title: "U14 B", who: "Sam", isMe: false });
  });
  it("prefers a coach or rep game from coming-up when it is sooner, and fixes its link", () => {
    const h = buildHome({ family, upcoming: [game("2026-12-14T00:00:00Z", "Reps v Bears")], now });
    expect(h.nextGame).toMatchObject({ title: "Reps v Bears", link: "/admin/coming-up", who: null });
  });
  it("uses the opponent wording when both views have the same game", () => {
    const h = buildHome({ family: fam([person({ isMe: true, nextMatch: { start: "2026-12-20T00:00:00Z", teamName: "Masters" } })]), upcoming: [game("2026-12-20T00:00:00Z", "Masters v Bears")], now });
    expect(h.nextGame?.title).toBe("Masters v Bears");
  });
  it("ignores games that have already started", () => {
    expect(buildHome({ family: fam([person({ isMe: true, nextMatch: { start: "2026-12-01T00:00:00Z", teamName: "x" } })]), upcoming: [game("2026-11-30T00:00:00Z")], now }).nextGame).toBeNull();
  });
  it("totals what is owed and says who owes it", () => {
    const h = buildHome({ family, now });
    expect(h.owing).toEqual({ totalCents: 7500, byPerson: [{ name: "You", cents: 5000 }, { name: "Sam", cents: 2500 }] });
  });
  it("gathers everything waiting for an answer, with whose it is", () => {
    const h = buildHome({ family, now });
    expect(h.attention.map((a) => `${a.who}: ${a.kind}`)).toEqual(["You: fee", "Sam: approval"]);
  });
  it("adds up messages and never goes negative", () => {
    expect(buildHome({ family, unreadChat: 3, unreadNotifications: 4, now }).messages).toEqual({ chat: 3, notifications: 4, total: 7 });
    expect(buildHome({ family, unreadChat: -2, now }).messages.total).toBe(0);
  });
  it("lists the children together, without you", () => {
    const h = buildHome({ family, now });
    expect(h.hasChildren).toBe(true);
    expect(h.children.map((c) => c.name)).toEqual(["Sam Lee", "Jo Lee"]);
  });
  it("works for someone with no family record, and stays out of the way when empty", () => {
    const none = buildHome({ family: null, now });
    expect(none).toMatchObject({ nextGame: null, hasChildren: false, owing: { totalCents: 0, byPerson: [] }, attention: [] });
    expect(isEmptyHome(none, false)).toBe(true);
    expect(isEmptyHome(buildHome({ family: null, unreadChat: 1, now }), false)).toBe(false);
    expect(isEmptyHome(none, true)).toBe(false);
  });
});
