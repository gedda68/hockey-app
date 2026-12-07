// lib/auth/totp.ts
// Time-based one-time passwords (RFC 6238, SHA-1, 6 digits, 30 s) for authenticator apps. Pure; node:crypto only.

import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const B32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
export const STEP_SECONDS = 30;

export const newSecret = () => base32Encode(randomBytes(20));

export function base32Encode(buf: Buffer): string {
  let bits = 0, value = 0, out = "";
  for (const b of buf) {
    value = (value << 8) | b; bits += 8;
    while (bits >= 5) { out += B32[(value >>> (bits - 5)) & 31]; bits -= 5; }
  }
  if (bits > 0) out += B32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(s: string): Buffer {
  const clean = s.toUpperCase().replace(/[^A-Z2-7]/g, "");
  let bits = 0, value = 0; const out: number[] = [];
  for (const ch of clean) {
    value = (value << 5) | B32.indexOf(ch); bits += 5;
    if (bits >= 8) { out.push((value >>> (bits - 8)) & 255); bits -= 8; }
  }
  return Buffer.from(out);
}

export function hotp(secret: string, counter: number, digits = 6): string {
  const buf = Buffer.alloc(8);
  buf.writeBigUInt64BE(BigInt(counter));
  const h = createHmac("sha1", base32Decode(secret)).update(buf).digest();
  const o = h[h.length - 1] & 15;
  const n = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(n % 10 ** digits).padStart(digits, "0");
}

export const stepAt = (ms: number) => Math.floor(ms / 1000 / STEP_SECONDS);
export const totpAt = (secret: string, ms = Date.now()) => hotp(secret, stepAt(ms));

/**
 * Checks a code against the current step and one either side (clock drift). Returns the step that matched, or
 * null. A step at or before `lastUsedStep` is refused, so one code can't be used twice.
 */
export function verifyTotp(secret: string, code: string, opts: { now?: number; lastUsedStep?: number | null; window?: number } = {}): number | null {
  const c = String(code ?? "").replace(/\s+/g, "");
  if (!/^\d{6}$/.test(c)) return null;
  const now = stepAt(opts.now ?? Date.now());
  const w = opts.window ?? 1;
  for (let d = -w; d <= w; d++) {
    const step = now + d;
    if (opts.lastUsedStep != null && step <= opts.lastUsedStep) continue;
    const want = Buffer.from(hotp(secret, step));
    const got = Buffer.from(c);
    if (want.length === got.length && timingSafeEqual(want, got)) return step;
  }
  return null;
}

export const otpauthUri = (secret: string, account: string, issuer = "Hockey") =>
  `otpauth://totp/${encodeURIComponent(`${issuer}:${account}`)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}&algorithm=SHA1&digits=6&period=${STEP_SECONDS}`;
