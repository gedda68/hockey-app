/* eslint-disable @typescript-eslint/no-explicit-any -- loose test doubles for Mongo documents */
import { describe, it, expect, vi, beforeEach } from "vitest";
import bcrypt from "bcryptjs";
import { NextRequest } from "next/server";
import { fakeMongo } from "../helpers/fakeMongo";
import { accountStateForSession, forgetAccountState } from "@/lib/auth/accountGate";
import { hashResetToken } from "@/lib/auth/passwordReset";

let db: ReturnType<typeof fakeMongo>;
let data: Record<string, any[]>;
const sent: { to: string; subject: string; html?: string; text?: string }[] = [];
vi.mock("@/lib/mongodb", () => ({ getDatabase: async () => db }));
vi.mock("@/lib/rateLimit", () => ({ rateLimitResponse: () => null }));
vi.mock("@/lib/email/client", () => ({ APP_URL: "http://localhost:3001", sendEmail: async (o: any) => { sent.push(o); } }));

const forgot = (await import("@/app/api/auth/forgot-password/route")).POST;
const forgotUser = (await import("@/app/api/auth/forgot-username/route")).POST;
const reset = await import("@/app/api/auth/reset-password/route");

const post = (url: string, body: unknown) => new NextRequest(`http://localhost:3001${url}`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } });
const tokenFromEmail = (i = sent.length - 1) => /token=([0-9a-f]{64})/.exec(sent[i].text ?? "")![1];

beforeEach(() => {
  sent.length = 0; forgetAccountState();
  data = {
    users: [{ _id: "o1", userId: "u1", username: "coach1", email: "shared@x.com", firstName: "Casey", status: "active", passwordHash: "old" }],
    members: [
      { _id: "665f1c2e8b3a4d0012345601", memberId: "MBR-1", personalInfo: { firstName: "Kid" }, contact: { primaryEmail: "shared@x.com" }, auth: { username: "kid001", passwordHash: "oldm", status: "active" } },
      { _id: "665f1c2e8b3a4d0012345602", memberId: "MBR-2", personalInfo: { firstName: "Gone" }, contact: { primaryEmail: "shared@x.com" }, auth: { username: "gone001", passwordHash: "x", status: "disabled" } },
    ],
    password_reset_tokens: [], auth_events: [], login_attempts: [],
  };
  db = fakeMongo(data);
});

describe("forgot password", () => {
  it("gives the same reply for an unknown address and a real one", async () => {
    const a = await (await forgot(post("/api/auth/forgot-password", { email: "nobody@x.com" }))).json();
    const b = await (await forgot(post("/api/auth/forgot-password", { email: "shared@x.com" }))).json();
    expect(a).toEqual(b);
  });

  it("sends one link per login that can sign in, each naming its username, and stores only hashes", async () => {
    await forgot(post("/api/auth/forgot-password", { email: "shared@x.com" }));
    expect(sent).toHaveLength(2); // the disabled member login gets nothing
    expect(sent.map((m) => m.text).join("\n")).toMatch(/coach1/);
    expect(sent.map((m) => m.text).join("\n")).toMatch(/kid001/);
    const stored = data.password_reset_tokens;
    expect(stored).toHaveLength(2);
    for (let i = 0; i < 2; i++) {
      const raw = tokenFromEmail(i);
      expect(JSON.stringify(stored)).not.toContain(raw);
      expect(stored.some((t) => t.tokenHash === hashResetToken(raw))).toBe(true);
    }
    const mins = (stored[0].expiresAt.getTime() - stored[0].createdAt.getTime()) / 60_000;
    expect(mins).toBe(30);
  });

  it("doesn't send another link for the same login within a minute", async () => {
    await forgot(post("/api/auth/forgot-password", { email: "shared@x.com" }));
    await forgot(post("/api/auth/forgot-password", { email: "shared@x.com" }));
    expect(sent).toHaveLength(2);
  });

  it("the username reminder replies the same and emails only real addresses", async () => {
    const a = await (await forgotUser(post("/api/auth/forgot-username", { email: "nobody@x.com" }))).json();
    const b = await (await forgotUser(post("/api/auth/forgot-username", { email: "shared@x.com" }))).json();
    expect(a).toEqual(b);
    expect(sent).toHaveLength(1);
    expect(sent[0].text).toMatch(/coach1/);
  });
});

describe("reset password", () => {
  it("sets the new password, signs out every session, notifies the person, and the link works once", async () => {
    await forgot(post("/api/auth/forgot-password", { email: "shared@x.com" }));
    const staffToken = [0, 1].map((i) => tokenFromEmail(i)).find((t) => data.password_reset_tokens.find((d) => d.tokenHash === hashResetToken(t))?.kind === "user")!;

    const old = { userId: "u1", staffUser: true, sessionVersion: 0 };
    expect(await accountStateForSession(db, old)).toBe("active");

    const ok = await reset.POST(post("/api/auth/reset-password", { token: staffToken, password: "Brand-new-pass-9", confirmPassword: "Brand-new-pass-9" }));
    expect(ok.status).toBe(200);
    expect(await bcrypt.compare("Brand-new-pass-9", data.users[0].passwordHash)).toBe(true);
    expect(data.users[0].sessionVersion).toBe(1);

    forgetAccountState();
    expect(await accountStateForSession(db, old)).toBe("disabled"); // the old cookie no longer works
    // a fresh sign-in does, even straight away (no stale answer from the old cookie)
    expect(await accountStateForSession(db, { ...old, sessionVersion: 1 })).toBe("active");

    expect(sent.at(-1)!.subject).toBe("Your password was changed");
    expect(data.auth_events.map((e) => e.type)).toContain("password_reset");

    const again = await reset.POST(post("/api/auth/reset-password", { token: staffToken, password: "Another-pass-99", confirmPassword: "Another-pass-99" }));
    expect(again.status).toBe(400);
  });

  it("refuses a password used recently, without using up the link, and remembers the old one", async () => {
    data.users[0].passwordHash = await bcrypt.hash("Old-pass-in-use-1", 4);
    data.users[0].passwordHistory = [await bcrypt.hash("Older-pass-used-2", 4)];
    await forgot(post("/api/auth/forgot-password", { email: "shared@x.com" }));
    const t = [0, 1].map((i) => tokenFromEmail(i)).find((x) => data.password_reset_tokens.find((d) => d.tokenHash === hashResetToken(x))?.kind === "user")!;
    for (const reused of ["Old-pass-in-use-1", "Older-pass-used-2"]) {
      const r = await reset.POST(post("/api/auth/reset-password", { token: t, password: reused, confirmPassword: reused }));
      expect(r.status).toBe(400);
      expect((await r.json()).error).toMatch(/used recently/);
    }
    const ok = await reset.POST(post("/api/auth/reset-password", { token: t, password: "Fresh-and-new-pass-3", confirmPassword: "Fresh-and-new-pass-3" }));
    expect(ok.status).toBe(200);
    expect(data.users[0].passwordHistory).toHaveLength(2);
    expect(await bcrypt.compare("Old-pass-in-use-1", data.users[0].passwordHistory[0])).toBe(true);
  });

  it("resets a member login in its own `auth` field (it used to write the wrong place)", async () => {
    await forgot(post("/api/auth/forgot-password", { email: "shared@x.com" }));
    const memberToken = [0, 1].map((i) => tokenFromEmail(i)).find((t) => data.password_reset_tokens.find((d) => d.tokenHash === hashResetToken(t))?.kind === "member")!;
    const res = await reset.POST(post("/api/auth/reset-password", { token: memberToken, password: "Member-new-pass-1", confirmPassword: "Member-new-pass-1" }));
    expect(res.status).toBe(200);
    expect(await bcrypt.compare("Member-new-pass-1", data.members[0].auth.passwordHash)).toBe(true);
    expect(data.members[0].passwordHash).toBeUndefined();
    expect(data.members[0].auth.sessionVersion).toBe(1);
  });

  it("refuses expired, made-up, and plain-text-stored tokens", async () => {
    await forgot(post("/api/auth/forgot-password", { email: "shared@x.com" }));
    const t = tokenFromEmail(0);
    data.password_reset_tokens.forEach((d) => { d.expiresAt = new Date(Date.now() - 1000); });
    expect((await reset.POST(post("/api/auth/reset-password", { token: t, password: "Brand-new-pass-9", confirmPassword: "Brand-new-pass-9" }))).status).toBe(400);
    expect((await reset.POST(post("/api/auth/reset-password", { token: "f".repeat(64), password: "Brand-new-pass-9", confirmPassword: "Brand-new-pass-9" }))).status).toBe(400);
    // a token document holding the raw token (old format) is no longer accepted
    data.password_reset_tokens.push({ token: "a".repeat(64), used: false, kind: "user", accountId: "u1", expiresAt: new Date(Date.now() + 60_000) });
    expect((await reset.POST(post("/api/auth/reset-password", { token: "a".repeat(64), password: "Brand-new-pass-9", confirmPassword: "Brand-new-pass-9" }))).status).toBe(400);
  });

  it("a reset clears a lock", async () => {
    data.login_attempts.push({ _id: "u:u1", fails: 0, lockCount: 1, lockedUntil: new Date(Date.now() + 600_000) });
    await forgot(post("/api/auth/forgot-password", { email: "shared@x.com" }));
    const staffToken = [0, 1].map((i) => tokenFromEmail(i)).find((t) => data.password_reset_tokens.find((d) => d.tokenHash === hashResetToken(t))?.kind === "user")!;
    await reset.POST(post("/api/auth/reset-password", { token: staffToken, password: "Brand-new-pass-9", confirmPassword: "Brand-new-pass-9" }));
    expect(data.login_attempts).toHaveLength(0);
  });
});
