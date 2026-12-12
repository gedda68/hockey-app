// @vitest-environment node
import { describe, it, expect, beforeEach, afterEach } from "vitest";
import { chatKeyConfigured, decryptChat, encryptChat, openMessage, sealMessage } from "@/lib/chat/crypto";
import { splitLinks } from "@/lib/chat/links";
import { MessageBody, PatchBody, canModerate, canPost, isAllowedEmoji, senderLabel, toggleReaction } from "@/lib/chat/rules";
import { teamChatsFromRosters } from "@/lib/chat/groups";

const KEY = "a-very-long-random-test-key-0123456789abcdef";
const OLD = "another-old-random-test-key-0123456789abcdef";
let saved: Record<string, string | undefined>;
beforeEach(() => { saved = { k: process.env.CHAT_ENCRYPTION_KEY, p: process.env.CHAT_ENCRYPTION_KEY_PREVIOUS }; process.env.CHAT_ENCRYPTION_KEY = KEY; delete process.env.CHAT_ENCRYPTION_KEY_PREVIOUS; });
afterEach(() => { for (const [n, v] of [["CHAT_ENCRYPTION_KEY", saved.k], ["CHAT_ENCRYPTION_KEY_PREVIOUS", saved.p]] as const) { if (v === undefined) delete process.env[n]; else process.env[n] = v; } });

describe("chat encryption", () => {
  it("round-trips and never stores the words", () => {
    const s = encryptChat("see you at training", "g1", "m1");
    expect(s).not.toContain("training");
    expect(s.startsWith("enc1.")).toBe(true);
    expect(decryptChat(s, "g1", "m1")).toBe("see you at training");
  });
  it("is bound to its group and message, and detects tampering", () => {
    const s = encryptChat("hi", "g1", "m1");
    expect(() => decryptChat(s, "g2", "m1")).toThrow();
    expect(() => decryptChat(s, "g1", "m2")).toThrow();
    const parts = s.split(".");
    parts[4] = Buffer.from("xxxxxxxx").toString("base64");
    expect(() => decryptChat(parts.join("."), "g1", "m1")).toThrow();
  });
  it("uses a fresh nonce each time", () => {
    expect(encryptChat("same", "g", "m")).not.toBe(encryptChat("same", "g", "m"));
  });
  it("reads old messages after the key is rotated", () => {
    process.env.CHAT_ENCRYPTION_KEY = OLD;
    const old = encryptChat("before", "g", "m");
    process.env.CHAT_ENCRYPTION_KEY = KEY;
    expect(() => decryptChat(old, "g", "m")).toThrow();
    process.env.CHAT_ENCRYPTION_KEY_PREVIOUS = OLD;
    expect(decryptChat(old, "g", "m")).toBe("before");
  });
  it("refuses to encrypt with no (or a short) key", () => {
    process.env.CHAT_ENCRYPTION_KEY = "short";
    expect(chatKeyConfigured()).toBe(false);
    expect(() => encryptChat("x", "g", "m")).toThrow();
  });
  it("seals and opens a whole message, returning null for junk", () => {
    const s = sealMessage({ t: "hello", n: "Sam K.", s: "goal" }, "g", "m");
    expect(openMessage(s, "g", "m")).toMatchObject({ t: "hello", n: "Sam K.", s: "goal" });
    expect(openMessage("nonsense", "g", "m")).toBeNull();
    expect(openMessage(s, "other", "m")).toBeNull();
  });
});

describe("links", () => {
  it("finds http(s) links with their host and trims trailing punctuation", () => {
    const parts = splitLinks("Draw is at https://www.example.com/draw. Thanks");
    expect(parts.map((p) => p.type)).toEqual(["text", "link", "text"]);
    expect(parts[1]).toMatchObject({ url: "https://www.example.com/draw", host: "example.com" });
  });
  it("ignores other schemes", () => {
    expect(splitLinks("javascript:alert(1) and ftp://x.y/z").every((p) => p.type === "text")).toBe(true);
  });
});

describe("rules", () => {
  it("lets under-18s post only where an adult is on the team staff", () => {
    expect(canPost({ isMinor: true, groupHasStaff: false })).toBe(false);
    expect(canPost({ isMinor: true, groupHasStaff: true })).toBe(true);
    expect(canPost({ isMinor: false, groupHasStaff: false })).toBe(true);
  });
  it("shows under-18s by first name and last initial", () => {
    expect(senderLabel("Sam", "Kelly", true)).toBe("Sam K.");
    expect(senderLabel("Sam", "Kelly", false)).toBe("Sam Kelly");
    expect(senderLabel("", "", false)).toBe("Member");
  });
  it("moderation is for moderators only", () => {
    expect(canModerate("moderator")).toBe(true);
    expect(canModerate("guardian")).toBe(false);
  });
  it("validates message bodies", () => {
    expect(MessageBody.safeParse({ text: "  " }).success).toBe(false);
    expect(MessageBody.safeParse({ text: "hi" }).success).toBe(true);
    expect(MessageBody.safeParse({ stickerId: "nope" }).success).toBe(false);
    expect(MessageBody.safeParse({ text: "x".repeat(2001) }).success).toBe(false);
    expect(PatchBody.safeParse({ action: "react", emoji: "👍" }).success).toBe(true);
    expect(PatchBody.safeParse({ action: "ban" }).success).toBe(false);
    expect(isAllowedEmoji("👍")).toBe(true);
    expect(isAllowedEmoji("<script>")).toBe(false);
  });
  it("toggles a reaction on and off", () => {
    const a = toggleReaction({}, "👍", "M1");
    expect(a).toEqual({ "👍": ["M1"] });
    expect(toggleReaction(a, "👍", "M2")).toEqual({ "👍": ["M1", "M2"] });
    expect(toggleReaction(a, "👍", "M1")).toEqual({});
  });
});

describe("team chats from rosters", () => {
  const rosters = [
    { id: "r-old", clubId: "c1", season: "2025", teams: [{ name: "U12", players: [{ id: "P1" }], coach: { memberId: "C1" } }] },
    { id: "r1", clubId: "c1", season: "2026", teams: [
      { name: "U12 Girls", players: [{ memberId: "P1" }, { id: "P2" }], coach: { memberId: "C1" } },
      { name: "Open A", players: [{ id: "P3" }] },
    ] },
  ];
  const club = () => "Home HC";
  it("puts a player in only their latest-season team, as a member, and the coach as moderator", () => {
    const p = teamChatsFromRosters(rosters, "P1", club);
    expect(p).toHaveLength(1);
    expect(p[0]).toMatchObject({ groupId: "team:r1:u12-girls", role: "member", hasStaff: true, name: "Home HC · U12 Girls" });
    expect(teamChatsFromRosters(rosters, "C1", club)[0].role).toBe("moderator");
  });
  it("flags a team with no staff, and omits teams the person isn't in", () => {
    const p = teamChatsFromRosters(rosters, "P3", club);
    expect(p).toHaveLength(1);
    expect(p[0].hasStaff).toBe(false);
    expect(teamChatsFromRosters(rosters, "nobody", club)).toEqual([]);
  });
});

import { ageOf, canUsePrivateChat, directGroupId, wouldLeaveNoAdmin, CreateGroupBody } from "@/lib/chat/rules";
describe("private chats and administrators", () => {
  const now = new Date("2026-12-12");
  it("private chats are for 16 and over, and unknown age doesn't count", () => {
    expect(ageOf("2010-12-13", now)).toBe(15);
    expect(canUsePrivateChat("2010-12-12", now)).toBe(true);
    expect(canUsePrivateChat("2010-12-13", now)).toBe(false);
    expect(canUsePrivateChat("2008-01-01", now)).toBe(true);
    expect(canUsePrivateChat(undefined, now)).toBe(false);
    expect(canUsePrivateChat("garbage", now)).toBe(false);
  });
  it("a private chat has one id whoever starts it", () => {
    expect(directGroupId("B", "A")).toBe(directGroupId("A", "B"));
  });
  it("never leaves a chat without an administrator", () => {
    expect(wouldLeaveNoAdmin(["A"], "A")).toBe(true);
    expect(wouldLeaveNoAdmin(["A", "B"], "A")).toBe(false);
    expect(wouldLeaveNoAdmin(["A"], "B")).toBe(false);
  });
  it("validates new chats", () => {
    expect(CreateGroupBody.safeParse({ kind: "group", name: "Social", memberIds: ["M2"] }).success).toBe(true);
    expect(CreateGroupBody.safeParse({ kind: "group", name: " " }).success).toBe(false);
    expect(CreateGroupBody.safeParse({ kind: "direct", memberId: "M2" }).success).toBe(true);
  });
});

import { needsGuardian } from "@/lib/chat/rules";
describe("under-16s need a parent or guardian in the chat", () => {
  it("applies under 16 only, and not when age is unknown", () => {
    const now = new Date("2026-12-12");
    expect(needsGuardian("2012-01-01", now)).toBe(true);
    expect(needsGuardian("2010-12-12", now)).toBe(false);
    expect(needsGuardian(undefined, now)).toBe(false);
  });
});

import { decryptBytes, encryptBytes } from "@/lib/chat/crypto";
import { sniffImage } from "@/lib/chat/images";
describe("chat pictures", () => {
  const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 0, 0]);
  it("recognises pictures by their bytes, whatever they're called", () => {
    expect(sniffImage(png)).toBe("image/png");
    expect(sniffImage(Uint8Array.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe("image/jpeg");
    expect(sniffImage(Buffer.from("GIF89a\0\0\0\0\0\0"))).toBe("image/gif");
    expect(sniffImage(Buffer.from("RIFF\0\0\0\0WEBPVP8 "))).toBe("image/webp");
    expect(sniffImage(Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>1</script></svg>"))).toBeNull();
    expect(sniffImage(Buffer.from("<html><body>hi</body></html>"))).toBeNull();
    expect(sniffImage(Buffer.from("tiny"))).toBeNull();
  });
  it("encrypts picture bytes, bound to the group and picture, and detects tampering", () => {
    process.env.CHAT_ENCRYPTION_KEY = "a-very-long-random-test-key-0123456789abcdef";
    const enc = encryptBytes(Buffer.from(png), "g1", "att1");
    expect(enc.includes(Buffer.from(png))).toBe(false);
    expect(decryptBytes(enc, "g1", "att1").equals(Buffer.from(png))).toBe(true);
    expect(() => decryptBytes(enc, "g2", "att1")).toThrow();
    expect(() => decryptBytes(enc, "g1", "att2")).toThrow();
    const bad = Buffer.from(enc); bad[bad.length - 1] ^= 1;
    expect(() => decryptBytes(bad, "g1", "att1")).toThrow();
  });
});
