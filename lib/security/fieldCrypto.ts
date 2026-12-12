// lib/security/fieldCrypto.ts
// Encrypts single sensitive values (identity numbers) stored in the database with AES-256-GCM.
//
//  - Key: FIELD_ENCRYPTION_KEY, any long random string of 32 or more characters.
//  - Rotation: move the old value to FIELD_ENCRYPTION_KEY_PREVIOUS (comma separated for several).
//  - A stored value looks like "fenc1.<key id>.<iv>.<tag>.<data>". Anything else is treated as not yet encrypted.
//  - Without a key, values are stored as they are (so nothing breaks before the key is set) and the admin screens
//    still show only the last four characters.

import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";

const PREFIX = "fenc1";
const MIN_LEN = 32;

export const fieldKeyConfigured = () => String(process.env.FIELD_ENCRYPTION_KEY ?? "").trim().length >= MIN_LEN;
export const isSealed = (v: unknown): v is string => typeof v === "string" && v.startsWith(`${PREFIX}.`);

const keyId = (s: string) => createHash("sha256").update(s).digest("hex").slice(0, 8);
const derive = (s: string, purpose: string) => Buffer.from(hkdfSync("sha256", s, "hockey-field-v1", purpose, 32));

function ring(): { id: string; secret: string }[] {
  const cur = String(process.env.FIELD_ENCRYPTION_KEY ?? "").trim();
  const prev = String(process.env.FIELD_ENCRYPTION_KEY_PREVIOUS ?? "").split(",").map((s) => s.trim());
  return [cur, ...prev].filter((s) => s.length >= MIN_LEN).map((secret) => ({ id: keyId(secret), secret }));
}

/** Encrypts when a key is set; otherwise returns the value unchanged. `purpose` ties a value to what it is (e.g. "wwcc"). */
export function sealField(plain: string, purpose: string): string {
  const [cur] = ring();
  if (!cur || !plain || isSealed(plain)) return plain;
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", derive(cur.secret, purpose), iv);
  c.setAAD(Buffer.from(purpose));
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [PREFIX, cur.id, iv.toString("base64"), c.getAuthTag().toString("base64"), enc.toString("base64")].join(".");
}

/** The plain value, or null when it can't be opened (no key, wrong key, damaged). Unsealed values come back as they are. */
export function openField(stored: unknown, purpose: string): string | null {
  if (typeof stored !== "string") return null;
  if (!isSealed(stored)) return stored;
  try {
    const [, id, iv, tag, data] = stored.split(".");
    const key = ring().find((k) => k.id === id);
    if (!key) return null;
    const d = createDecipheriv("aes-256-gcm", derive(key.secret, purpose), Buffer.from(iv, "base64"));
    d.setAAD(Buffer.from(purpose));
    d.setAuthTag(Buffer.from(tag, "base64"));
    return Buffer.concat([d.update(Buffer.from(data, "base64")), d.final()]).toString("utf8");
  } catch {
    return null;
  }
}

/** "•••• 1234": only the last four characters, never the whole value. */
export const maskTail = (plain: string | null | undefined): string => {
  const s = String(plain ?? "").trim();
  return s ? `•••• ${s.slice(-4)}` : "";
};
