/* eslint-disable @typescript-eslint/no-explicit-any -- loose test doubles for Mongo documents */
import { describe, it, expect, vi, beforeEach } from "vitest";
import bcrypt from "bcryptjs";
import { NextRequest } from "next/server";
import { fakeMongo } from "../helpers/fakeMongo";

let db: ReturnType<typeof fakeMongo>;
let data: Record<string, any[]>;
vi.mock("@/lib/mongodb", () => ({
  getDatabase: async () => db,
  isMongoAuthError: () => false,
  isMongoConnectionError: () => false,
}));
vi.mock("@/lib/rateLimit", () => ({ rateLimitResponse: () => null }));

const { POST } = await import("@/app/api/auth/login/route");

const login = (username: string, password: string) =>
  POST(new NextRequest("http://localhost:3001/api/auth/login", { method: "POST", body: JSON.stringify({ username, password }), headers: { "content-type": "application/json" } }));

beforeEach(async () => {
  process.env.JWT_SECRET = "test-secret-test-secret-test-secret-123";
  data = {
    users: [{ _id: "o1", userId: "u1", username: "coach1", email: "c@x.com", firstName: "Casey", role: "coach", clubId: "chc", status: "active", passwordHash: await bcrypt.hash("Right-pass-1", 4) }],
    members: [], clubs: [], associations: [], auth_events: [], login_attempts: [],
  };
  db = fakeMongo(data);
});

describe("login lockout", () => {
  it("signs in with the right password and logs it", async () => {
    const res = await login("coach1", "Right-pass-1");
    expect(res.status).toBe(200);
    expect(data.auth_events.map((e) => e.type)).toContain("login");
  });

  it("locks after five wrong passwords; even the right password is then refused", async () => {
    for (let i = 0; i < 5; i++) expect((await login("coach1", "nope")).status).toBe(401);
    const locked = await login("coach1", "Right-pass-1");
    expect(locked.status).toBe(429);
    expect((await locked.json()).error).toMatch(/Too many failed sign-in attempts/);
    expect(data.auth_events.map((e) => e.type)).toContain("account_locked");
  });

  it("a name that matches no login is counted and locked the same way (no way to tell who has an account)", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) statuses.push((await login("nobody-here", "whatever")).status);
    expect(statuses).toEqual([401, 401, 401, 401, 401, 429]);
    const real: number[] = [];
    for (let i = 0; i < 6; i++) real.push((await login("coach1", "whatever")).status);
    expect(real).toEqual(statuses);
  });

  it("username and email share one counter", async () => {
    for (let i = 0; i < 3; i++) await login("coach1", "nope");
    for (let i = 0; i < 2; i++) await login("c@x.com", "nope");
    expect((await login("coach1", "Right-pass-1")).status).toBe(429);
  });

  it("a successful sign-in clears earlier failures", async () => {
    for (let i = 0; i < 4; i++) await login("coach1", "nope");
    expect((await login("coach1", "Right-pass-1")).status).toBe(200);
    for (let i = 0; i < 4; i++) expect((await login("coach1", "nope")).status).toBe(401);
  });

  it("an administrator's unlock clears the lock", async () => {
    for (let i = 0; i < 5; i++) await login("coach1", "nope");
    expect((await login("coach1", "Right-pass-1")).status).toBe(429);
    const { clearAttempts } = await import("@/lib/auth/loginAttempts");
    await clearAttempts(db, "u:u1");
    expect((await login("coach1", "Right-pass-1")).status).toBe(200);
  });
});
