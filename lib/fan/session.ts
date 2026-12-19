// lib/fan/session.ts — the fan (fantasy league) sign-in. Completely separate from the staff and member session:
// its own cookie, its own signing key and its own audience, so one can never be mistaken for the other.
import { cookies } from "next/headers";
import type { NextResponse } from "next/server";
import { SignJWT, jwtVerify } from "jose";

const DAYS = 30;
export interface FanSession { fanId: string; nickname: string }

export const fanCookieName = () => (process.env.NODE_ENV === "production" ? "__Host-fan-session" : "fan-session");

function key(): Uint8Array {
  const secret = process.env.JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET environment variable is not set");
  return new TextEncoder().encode(`${secret}:fan-league`);
}

export async function signFanToken(s: FanSession): Promise<string> {
  return new SignJWT({ nick: s.nickname }).setProtectedHeader({ alg: "HS256" }).setSubject(s.fanId).setAudience("fan-league").setIssuedAt().setExpirationTime(`${DAYS}d`).sign(key());
}

export async function readFanToken(token: string | undefined | null): Promise<FanSession | null> {
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, key(), { algorithms: ["HS256"], audience: "fan-league" });
    return payload.sub ? { fanId: payload.sub, nickname: String(payload.nick ?? "") } : null;
  } catch { return null; }
}

/** The signed-in fan for this request, or null. */
export async function getFanSession(): Promise<FanSession | null> {
  return readFanToken((await cookies()).get(fanCookieName())?.value);
}

export async function setFanCookie(res: NextResponse, s: FanSession): Promise<void> {
  res.cookies.set(fanCookieName(), await signFanToken(s), { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: DAYS * 86400 });
}
export function clearFanCookie(res: NextResponse): void {
  res.cookies.set(fanCookieName(), "", { httpOnly: true, secure: process.env.NODE_ENV === "production", sameSite: "lax", path: "/", maxAge: 0 });
}
