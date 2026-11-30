import { describe, it, expect } from "vitest";
import { canSeeProtected, isProtected, redactProtected, transition } from "@/lib/members/protection";
import { protectMember } from "@/lib/members/sharing";
import { memberPhotoIfConsented } from "@/lib/data/matchPlayers";
import { preservePrivateFields } from "@/lib/members/privacy";

const m = () => ({ memberId: "m1", privacy: { protected: true }, membership: { clubId: "c1", associationId: "a1" }, consents: { photoConsent: true },
  personalInfo: { firstName: "Sam", lastName: "Lee", dateOfBirth: "2010-05-01", photoUrl: "https://x/p.jpg" }, contact: { primaryEmail: "s@x.com", mobile: "0400" }, address: { street: "1 St", suburb: "S", state: "Q", postcode: "4000", country: "AU" }, protection: { status: "active", reasonKept: "court order" } });

describe("who sees a protected member", () => {
  it("the member, their club registrar, their association registrar and a super-admin do", () => {
    expect(canSeeProtected(m(), { memberId: "m1" })).toBe(true);
    expect(canSeeProtected(m(), { role: "registrar", clubId: "c1" })).toBe(true);
    expect(canSeeProtected(m(), { role: "assoc-registrar", associationId: "a1" })).toBe(true);
    expect(canSeeProtected(m(), { role: "super-admin" })).toBe(true);
  });
  it("so do the club's and association's team management roles", () => {
    for (const v of [{ role: "coach", clubId: "c1" }, { role: "club-admin", clubId: "c1" }, { role: "team-selector", clubId: "c1" }, { role: "assoc-selector", associationId: "a1" }, { role: "association-admin", associationId: "a1" }]) expect(canSeeProtected(m(), v)).toBe(true);
  });
  it("other members, other clubs and associations, ordinary roles and the public do not", () => {
    for (const v of [null, { memberId: "m2" }, { role: "registrar", clubId: "c2" }, { role: "coach", clubId: "c2" }, { role: "assoc-registrar", associationId: "a2" }, { role: "association-admin", associationId: "a2" }, { role: "player", clubId: "c1" }]) expect(canSeeProtected(m(), v)).toBe(false);
  });
});

describe("redaction", () => {
  it("removes photo, date of birth, contact and address, and the reason, but keeps the name", () => {
    const r = redactProtected(m(), { memberId: "m2" }) as ReturnType<typeof m> & { protectedProfile?: boolean };
    expect(r.personalInfo).toMatchObject({ firstName: "Sam", dateOfBirth: null, photoUrl: null });
    expect(r.contact).toMatchObject({ primaryEmail: "", mobile: "" });
    expect(r.address.street).toBe(""); expect(r.protection).toBeUndefined(); expect(r.protectedProfile).toBe(true);
  });
  it("leaves the record alone for people who may see it, and for members who aren't protected", () => {
    expect(redactProtected(m(), { role: "registrar", clubId: "c1" })).toEqual(m());
    const open = { ...m(), privacy: { protected: false } };
    expect(redactProtected(open, null)).toEqual(open);
    expect(isProtected(open)).toBe(false);
  });
  it("goes through protectMember, so every member list is covered", () => {
    expect((protectMember(m(), { role: "player", clubId: "c1", memberId: "m9" }) as ReturnType<typeof m>).personalInfo.dateOfBirth).toBeNull();
    expect((protectMember(m(), { role: "registrar", clubId: "c1", memberId: "m9" }) as ReturnType<typeof m>).personalInfo.dateOfBirth).toBe("2010-05-01");
  });
  it("public photos are withheld even with photo consent", () => {
    expect(memberPhotoIfConsented(m())).toBeNull();
    expect(memberPhotoIfConsented({ ...m(), privacy: { protected: false } })).toBe("https://x/p.jpg");
  });
});

describe("an ordinary save can't change protection", () => {
  it("keeps the stored switch and review record for anyone but the member", () => {
    const out = preservePrivateFields({ ...m(), privacy: { protected: true } }, { privacy: { protected: false }, protection: undefined, x: 1 } as never, false) as Record<string, unknown>;
    expect((out.privacy as { protected: boolean }).protected).toBe(true);
    expect(out.protection).toEqual(m().protection);
  });
});

describe("transitions", () => {
  const active = { status: "active" as const, since: "t" };
  it("switching on is the member's, with a reason", () => {
    expect(transition(null, "enable", { isSubject: true, isReviewer: false, note: "court order in place" })).toEqual({ ok: true });
    expect(transition(null, "enable", { isSubject: true, isReviewer: false, note: "x" })).toMatchObject({ ok: false });
    expect(transition(null, "enable", { isSubject: false, isReviewer: true, note: "court order in place" })).toMatchObject({ ok: false });
    expect(transition(active, "enable", { isSubject: true, isReviewer: false, note: "court order in place" })).toMatchObject({ ok: false });
  });
  it("switching off: the member asks, a different reviewer decides with a reason", () => {
    expect(transition(active, "request_off", { isSubject: true, isReviewer: false, note: "no longer needed now" })).toEqual({ ok: true });
    const asked = { ...active, status: "off_requested" as const };
    expect(transition(asked, "approve_off", { isSubject: true, isReviewer: true, note: "approving my own" })).toMatchObject({ ok: false });
    expect(transition(asked, "approve_off", { isSubject: false, isReviewer: true, note: "" })).toMatchObject({ ok: false });
    expect(transition(asked, "approve_off", { isSubject: false, isReviewer: true, note: "confirmed with the member by phone" })).toEqual({ ok: true });
    expect(transition(active, "approve_off", { isSubject: false, isReviewer: true, note: "confirmed with the member by phone" })).toMatchObject({ ok: false });
  });
  it("confirming needs a reviewer who isn't the member", () => {
    expect(transition(active, "confirm", { isSubject: false, isReviewer: true })).toEqual({ ok: true });
    expect(transition(active, "confirm", { isSubject: true, isReviewer: true })).toMatchObject({ ok: false });
    expect(transition({ ...active, reviewed: { by: "u", at: "t" } }, "confirm", { isSubject: false, isReviewer: true })).toMatchObject({ ok: false });
  });
});
