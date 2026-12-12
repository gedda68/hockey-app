// Chat messages are stored encrypted (AES-256-GCM), never as plain text.
//
//  - Master key: CHAT_ENCRYPTION_KEY (any long random string, 32+ characters). Without it chat refuses to send.
//  - Rotation: move the old value to CHAT_ENCRYPTION_KEY_PREVIOUS (comma separated for several). New messages use the
//    current key; old messages still open with a previous one.
//  - Each group gets its own key derived from the master (HKDF), and each message is bound to its group and id
//    (authenticated data), so a stored message can't be copied into another group or another place.
//
// This protects chat in the database, in backups and from anyone who gets at the database without the key. It is not
// end-to-end encryption: the server can read messages, which is what lets coaches, guardians and administrators
// moderate a children's sport chat.

import { createCipheriv, createDecipheriv, createHash, hkdfSync, randomBytes } from "node:crypto";

const PREFIX = "enc1";
const MIN_LEN = 32;

export const chatKeyConfigured = () => String(process.env.CHAT_ENCRYPTION_KEY ?? "").trim().length >= MIN_LEN;

const keyId = (secret: string) => createHash("sha256").update(secret).digest("hex").slice(0, 8);
const derive = (secret: string, groupId: string) => Buffer.from(hkdfSync("sha256", secret, "hockey-chat-v1", groupId, 32));

function ring(): { id: string; secret: string }[] {
  const cur = String(process.env.CHAT_ENCRYPTION_KEY ?? "").trim();
  const prev = String(process.env.CHAT_ENCRYPTION_KEY_PREVIOUS ?? "").split(",").map((s) => s.trim()).filter((s) => s.length >= MIN_LEN);
  return [cur, ...prev].filter((s) => s.length >= MIN_LEN).map((secret) => ({ id: keyId(secret), secret }));
}

export function encryptChat(plain: string, groupId: string, messageId: string): string {
  const [current] = ring();
  if (!current) throw new Error("CHAT_ENCRYPTION_KEY is not set (use a random string of 32 or more characters)");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", derive(current.secret, groupId), iv);
  c.setAAD(Buffer.from(`${groupId}:${messageId}`));
  const enc = Buffer.concat([c.update(plain, "utf8"), c.final()]);
  return [PREFIX, current.id, iv, c.getAuthTag(), enc].map((p) => (typeof p === "string" ? p : p.toString("base64"))).join(".");
}

export function decryptChat(stored: string, groupId: string, messageId: string): string {
  const [prefix, id, iv64, tag64, enc64] = String(stored).split(".");
  if (prefix !== PREFIX || !id || !iv64 || !tag64 || !enc64) throw new Error("Stored message is malformed");
  const keys = ring();
  const key = keys.find((k) => k.id === id);
  if (!key) throw new Error("No key available for this message");
  const d = createDecipheriv("aes-256-gcm", derive(key.secret, groupId), Buffer.from(iv64, "base64"));
  d.setAAD(Buffer.from(`${groupId}:${messageId}`));
  d.setAuthTag(Buffer.from(tag64, "base64"));
  return Buffer.concat([d.update(Buffer.from(enc64, "base64")), d.final()]).toString("utf8");
}

/** What goes inside the encrypted part of a message. Everything a reader would call "the message". */
export type SealedMessage = { t: string; n: string; s?: string; i?: string; l?: { u: string; h: string }[] };
export const sealMessage = (m: SealedMessage, groupId: string, messageId: string) => encryptChat(JSON.stringify(m), groupId, messageId);
export function openMessage(stored: string, groupId: string, messageId: string): SealedMessage | null {
  try {
    const m = JSON.parse(decryptChat(stored, groupId, messageId));
    return m && typeof m.t === "string" ? (m as SealedMessage) : null;
  } catch {
    return null;
  }
}

// ── Pictures ─────────────────────────────────────────────────────────────────────────────────────────────────────────
// Same key scheme as messages: bytes = keyId(8 ascii) + iv(12) + tag(16) + ciphertext, bound to the group and picture id.

export function encryptBytes(plain: Buffer, groupId: string, attachmentId: string): Buffer {
  const [current] = ring();
  if (!current) throw new Error("CHAT_ENCRYPTION_KEY is not set (use a random string of 32 or more characters)");
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", derive(current.secret, groupId), iv);
  c.setAAD(Buffer.from(`${groupId}:${attachmentId}`));
  const enc = Buffer.concat([c.update(plain), c.final()]);
  return Buffer.concat([Buffer.from(current.id, "ascii"), iv, c.getAuthTag(), enc]);
}

export function decryptBytes(stored: Buffer, groupId: string, attachmentId: string): Buffer {
  if (stored.length < 8 + 12 + 16) throw new Error("Stored picture is malformed");
  const key = ring().find((k) => k.id === stored.subarray(0, 8).toString("ascii"));
  if (!key) throw new Error("No key available for this picture");
  const d = createDecipheriv("aes-256-gcm", derive(key.secret, groupId), stored.subarray(8, 20));
  d.setAAD(Buffer.from(`${groupId}:${attachmentId}`));
  d.setAuthTag(stored.subarray(20, 36));
  return Buffer.concat([d.update(stored.subarray(36)), d.final()]);
}
