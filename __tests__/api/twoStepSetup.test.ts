/* eslint-disable @typescript-eslint/no-explicit-any -- loose test doubles for Mongo documents */
import { describe, it, expect, vi, beforeEach } from "vitest";
import bcrypt from "bcryptjs";
import { NextRequest } from "next/server";
import { fakeMongo } from "../helpers/fakeMongo";
import { totpAt } from "@/lib/auth/totp";

let db: ReturnType<typeof fakeMongo>; let data: Record<string, any[]>; let session: any;
const attached: any[] = [];
vi.mock("@/lib/mongodb", () => ({ getDatabase: async () => db }));
vi.mock("@/lib/auth/session", () => ({ getSession: async () => session, attachSessionCookie: async (_r: any, s: any) => { attached.push(s); } }));
vi.mock("@/lib/email/client", () => ({ APP_URL: "http://x", sendEmail: async () => ({ success: true }) }));
vi.mock("qrcode", () => ({ default: { toDataURL: async () => "data:image/png;base64,AAAA" } }));
const { GET, POST, DELETE } = await import("@/app/api/account/two-step/route");
const { openSecret } = await import("@/lib/auth/twoStep");

const req = (method: string, body?: object) => new NextRequest("http://x/api/account/two-step", { method, body: body ? JSON.stringify(body) : undefined, headers: { "content-type": "application/json" } });

beforeEach(async () => {
  attached.length = 0;
  const passwordHash = await bcrypt.hash("Right-pass-1", 4);
  data = { users: [
    { _id: "o1", userId: "u1", username: "boss", email: "b@x.com", role: "club-admin", passwordHash },
    { _id: "o2", userId: "u2", username: "coach", email: "c@x.com", role: "coach", passwordHash },
  ], members: [], auth_settings: [], auth_events: [] };
  db = fakeMongo(data);
  session = { userId: "u1", username: "boss", role: "club-admin", staffUser: true, twoStepRequired: true };
});

describe("setting up two-step verification", () => {
  it("authenticator app: begin, confirm with a real code, get backup codes, and the set-up lock is lifted", async () => {
    const begin = await (await POST(req("POST", { action: "begin-app" }))).json();
    expect(begin.secret).toMatch(/^[A-Z2-7]{32}$/);
    expect(data.users[0].twoStep.enabledAt).toBeUndefined(); // not on until confirmed
    expect(JSON.stringify(data.users[0].twoStep)).not.toContain(begin.secret); // sealed

    const wrong = await POST(req("POST", { action: "confirm", code: "000000" }));
    expect(wrong.status).toBe(400);

    const done = await (await POST(req("POST", { action: "confirm", code: totpAt(begin.secret) }))).json();
    expect(done.enabled).toBe(true);
    expect(done.backupCodes).toHaveLength(10);
    expect(openSecret(data.users[0].twoStep.secretEnc)).toBe(begin.secret);
    expect(data.users[0].twoStep.backupCodes[0]).not.toBe(done.backupCodes[0]); // hashed
    expect(attached[0].twoStepRequired).toBeUndefined();
    expect(data.auth_events.map((e) => e.type)).toContain("two_step_enabled");
  });

  it("status shows it is required for administrators", async () => {
    const st = await (await GET()).json();
    expect(st).toMatchObject({ enabled: false, required: true, email: "b@x.com" });
  });

  it("an administrator can't turn it off, even with the right password", async () => {
    data.users[0].twoStep = { method: "email", enabledAt: new Date(), backupCodes: [] };
    const r = await DELETE(req("DELETE", { password: "Right-pass-1" }));
    expect(r.status).toBe(403);
    expect(data.users[0].twoStep).toBeTruthy();
  });

  it("other roles can turn it off, but only with their password", async () => {
    session = { userId: "u2", username: "coach", role: "coach", staffUser: true };
    data.users[1].twoStep = { method: "email", enabledAt: new Date(), backupCodes: [] };
    expect((await DELETE(req("DELETE", { password: "nope" }))).status).toBe(403);
    expect((await DELETE(req("DELETE", { password: "Right-pass-1" }))).status).toBe(200);
    expect(data.users[1].twoStep).toBeUndefined();
    expect(data.auth_events.map((e) => e.type)).toContain("two_step_disabled");
  });

  it("new backup codes need the password and replace the old ones", async () => {
    session = { userId: "u2", username: "coach", role: "coach", staffUser: true };
    data.users[1].twoStep = { method: "email", enabledAt: new Date(), backupCodes: ["old"] };
    expect((await POST(req("POST", { action: "new-backup-codes", password: "bad" }))).status).toBe(403);
    const d = await (await POST(req("POST", { action: "new-backup-codes", password: "Right-pass-1" }))).json();
    expect(d.backupCodes).toHaveLength(10);
    expect(data.users[1].twoStep.backupCodes).not.toContain("old");
  });

  it("needs a signed-in person", async () => {
    session = null;
    expect((await GET()).status).toBe(401);
    expect((await POST(req("POST", { action: "begin-app" }))).status).toBe(401);
  });
});
