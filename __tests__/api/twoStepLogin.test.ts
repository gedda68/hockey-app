/* eslint-disable @typescript-eslint/no-explicit-any -- loose test doubles for Mongo documents */
import { describe, it, expect, vi, beforeEach } from "vitest";
import bcrypt from "bcryptjs";
import { NextRequest } from "next/server";
import { fakeMongo } from "../helpers/fakeMongo";
import { newSecret, totpAt } from "@/lib/auth/totp";
import { newBackupCodes, sealSecret } from "@/lib/auth/twoStep";

let db: ReturnType<typeof fakeMongo>;
let data: Record<string, any[]>;
vi.mock("@/lib/mongodb", () => ({ getDatabase: async () => db, isMongoAuthError: () => false, isMongoConnectionError: () => false }));
vi.mock("@/lib/rateLimit", () => ({ rateLimitResponse: () => null }));
const sent: any[] = [];
vi.mock("@/lib/email/client", () => ({ APP_URL: "http://localhost:3001", sendEmail: async (m: any) => { sent.push(m); return { success: true }; } }));

const { POST: loginPost } = await import("@/app/api/auth/login/route");
const { POST: stepPost } = await import("@/app/api/auth/two-step/route");
const { decodeSessionToken } = await import("@/lib/auth/session");

const post = (fn: any, url: string, body: object) => fn(new NextRequest(`http://localhost:3001${url}`, { method: "POST", body: JSON.stringify(body), headers: { "content-type": "application/json" } }));
const login = (username: string) => post(loginPost, "/api/auth/login", { username, password: "Right-pass-1" });
const step = (challenge: string, code: string) => post(stepPost, "/api/auth/two-step", { challenge, code });
const sessionCookie = (res: Response) => /(?:^|[,\s])(?:__Host-)?session=([^;]+)/.exec(res.headers.get("set-cookie") ?? "")?.[1];

let secret: string; let backup: ReturnType<typeof newBackupCodes>;
beforeEach(async () => {
  process.env.JWT_SECRET = "test-secret-test-secret-test-secret-123";
  sent.length = 0;
  secret = newSecret(); backup = newBackupCodes(3);
  const passwordHash = await bcrypt.hash("Right-pass-1", 4);
  data = {
    users: [
      { _id: "o1", userId: "u1", username: "plain", email: "p@x.com", firstName: "Pat", role: "coach", clubId: "chc", status: "active", passwordHash },
      { _id: "o2", userId: "u2", username: "secured", email: "s@x.com", firstName: "Sam", role: "club-admin", clubId: "chc", status: "active", passwordHash,
        twoStep: { method: "app", secretEnc: sealSecret(secret), enabledAt: new Date(), backupCodes: backup.hashes } },
      { _id: "o3", userId: "u3", username: "newadmin", email: "n@x.com", firstName: "Nia", role: "club-admin", clubId: "chc", status: "active", passwordHash },
      { _id: "o4", userId: "u4", username: "mailer", email: "m@x.com", firstName: "Max", role: "coach", clubId: "chc", status: "active", passwordHash,
        twoStep: { method: "email", enabledAt: new Date(), backupCodes: [] } },
    ],
    members: [], clubs: [], associations: [], auth_events: [], login_attempts: [],
  };
  db = fakeMongo(data);
});

describe("two-step sign-in", () => {
  it("a login without it signs in straight away", async () => {
    const res = await login("plain");
    expect(res.status).toBe(200);
    expect((await res.json()).twoStep).toBeUndefined();
    expect(sessionCookie(res)).toBeTruthy();
  });

  it("a login with it gets a challenge and NO session until the code is right", async () => {
    const res = await login("secured");
    const body = await res.json();
    expect(body).toMatchObject({ twoStep: true, method: "app" });
    expect(sessionCookie(res)).toBeFalsy();
    expect(data.auth_events.some((e) => e.type === "login")).toBe(false);

    const bad = await step(body.challenge, "000000");
    expect(bad.status).toBe(401);
    expect(sessionCookie(bad)).toBeFalsy();

    const ok = await step(body.challenge, totpAt(secret));
    expect(ok.status).toBe(200);
    expect(sessionCookie(ok)).toBeTruthy();
    expect(data.auth_events.find((e) => e.type === "login")?.detail.twoStep).toBe("app");
  });

  it("the same code can't be used twice", async () => {
    const code = totpAt(secret);
    const c1 = (await (await login("secured")).json()).challenge;
    expect((await step(c1, code)).status).toBe(200);
    const c2 = (await (await login("secured")).json()).challenge;
    expect((await step(c2, code)).status).toBe(401);
  });

  it("a backup code works once", async () => {
    const c1 = (await (await login("secured")).json()).challenge;
    const ok = await step(c1, backup.plain[0]);
    expect(ok.status).toBe(200);
    expect(data.auth_events.find((e) => e.type === "login")?.detail.twoStep).toBe("backup");
    const c2 = (await (await login("secured")).json()).challenge;
    expect((await step(c2, backup.plain[0])).status).toBe(401);
  });

  it("five wrong codes lock the second step", async () => {
    const c = (await (await login("secured")).json()).challenge;
    for (let i = 0; i < 5; i++) expect((await step(c, "000000")).status).toBe(401);
    const locked = await step(c, totpAt(secret));
    expect(locked.status).toBe(429);
  });

  it("a made-up or tampered challenge is refused", async () => {
    expect((await step("nonsense", "123456")).status).toBe(401);
    const c = (await (await login("secured")).json()).challenge;
    expect((await step(c + "a", totpAt(secret))).status).toBe(401);
  });

  it("an emailed code is sent at the password step and works", async () => {
    const res = await login("mailer");
    const body = await res.json();
    expect(body.method).toBe("email");
    expect(sent).toHaveLength(1);
    const code = /\d{6}/.exec(sent[0].subject)![0];
    expect((await step(body.challenge, code)).status).toBe(200);
  });

  it("a login disabled between the two steps is refused", async () => {
    const c = (await (await login("secured")).json()).challenge;
    data.users[1].status = "disabled";
    expect((await step(c, totpAt(secret))).status).toBeGreaterThanOrEqual(400);
  });
});

describe("administrators without it", () => {
  it("get a session limited to the set-up page", async () => {
    const res = await login("newadmin");
    const body = await res.json();
    expect(body.twoStepSetup).toBe(true);
    const sd = await decodeSessionToken(sessionCookie(res)!);
    expect(sd?.twoStepRequired).toBe(true);
  });
  it("other roles are not forced", async () => {
    const body = await (await login("plain")).json();
    expect(body.twoStepSetup).toBe(false);
  });
  it("can be switched off in settings", async () => {
    data.auth_settings = [{ _id: "auth", twoStepForAdmins: false }];
    const body = await (await login("newadmin")).json();
    expect(body.twoStepSetup).toBe(false);
  });
});
