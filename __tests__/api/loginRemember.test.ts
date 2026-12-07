/* eslint-disable @typescript-eslint/no-explicit-any -- loose test doubles for Mongo documents */
import { describe, it, expect, vi, beforeEach } from "vitest";
import bcrypt from "bcryptjs";
import { NextRequest } from "next/server";
import { fakeMongo } from "../helpers/fakeMongo";

let db: ReturnType<typeof fakeMongo>;
let data: Record<string, any[]>;
vi.mock("@/lib/mongodb", () => ({ getDatabase: async () => db, isMongoAuthError: () => false, isMongoConnectionError: () => false }));
vi.mock("@/lib/rateLimit", () => ({ rateLimitResponse: () => null }));
const sent: any[] = [];
vi.mock("@/lib/email/client", () => ({ APP_URL: "http://localhost:3001", sendEmail: async (m: any) => { sent.push(m); return { success: true }; } }));

const { POST } = await import("@/app/api/auth/login/route");
const CHROME = "Mozilla/5.0 (Windows NT 10.0) Chrome/120.0 Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Version/17.0 Mobile Safari/604.1";

const login = (username: string, rememberMe: boolean, ua = CHROME, country = "AU") =>
  POST(new NextRequest("http://localhost:3001/api/auth/login", {
    method: "POST", body: JSON.stringify({ username, password: "Right-pass-1", rememberMe }),
    headers: { "content-type": "application/json", "user-agent": ua, "x-vercel-ip-country": country },
  }));

beforeEach(async () => {
  process.env.JWT_SECRET = "test-secret-test-secret-test-secret-123";
  sent.length = 0;
  const passwordHash = await bcrypt.hash("Right-pass-1", 4);
  data = {
    users: [
      { _id: "o1", userId: "u1", username: "player1", email: "p@x.com", firstName: "Pat", role: "player", clubId: "chc", status: "active", passwordHash },
      { _id: "o2", userId: "u2", username: "boss", email: "b@x.com", firstName: "Bo", role: "club-admin", clubId: "chc", status: "active", passwordHash },
    ],
    members: [], clubs: [], associations: [], auth_events: [], login_attempts: [],
  };
  db = fakeMongo(data);
});

const cookie = (res: Response) => res.headers.get("set-cookie") ?? "";

describe("remember me", () => {
  it("a normal sign-in has a session cookie (no expiry)", async () => {
    expect(cookie(await login("player1", false))).not.toMatch(/expires=/i);
  });
  it("a remembered member gets a long-lived cookie", async () => {
    expect(cookie(await login("player1", true))).toMatch(/expires=/i);
  });
  it("an administrator can't be remembered", async () => {
    expect(cookie(await login("boss", true))).not.toMatch(/expires=/i);
    expect(data.auth_events.find((e) => e.type === "login")?.detail.remember).toBe(true); // asked for, not granted
  });
});

describe("new device warnings", () => {
  it("is quiet the first time, then warns on a new device and a new country", async () => {
    await login("player1", false);
    expect(sent).toHaveLength(0);
    await login("player1", false); // same device
    expect(sent).toHaveLength(0);
    await login("player1", false, IPHONE);
    expect(sent).toHaveLength(1);
    expect(sent[0].subject).toMatch(/new device/i);
    await login("player1", false, CHROME, "NZ");
    expect(sent).toHaveLength(2);
    expect(sent[1].subject).toMatch(/new country/i);
    const flags = data.auth_events.filter((e) => e.type === "login").map((e) => e.detail.newDevice || e.detail.newCountry);
    expect(flags).toEqual([false, false, true, true]);
  });
});
