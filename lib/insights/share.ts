// lib/insights/share.ts — private view-only links to a saved report. The link holds a random token; only its hash is stored,
// it expires, it can be switched off, and it opens one saved report and nothing else.
import { createHash, randomBytes } from "crypto";
import type { Db } from "mongodb";
import { SNAPSHOTS, type Kind } from "@/lib/insights/server";
import type { Sheet } from "@/lib/insights/files";

export const SHARES = "report_shares";
export const DEFAULT_DAYS = 14;
export const MAX_DAYS = 90;
/** Only reports of totals and rankings of clubs can leave the organisation; anything that can list people stays inside. */
export const SHAREABLE: readonly Kind[] = ["counts", "targets", "forecast", "channels", "catchment", "competition", "league", "matchstats", "sitestats", "trends", "reach", "money", "assocmoney", "cash"];

export const isShareable = (k: Kind) => SHAREABLE.includes(k);
export const newToken = () => randomBytes(32).toString("base64url");
export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
export const clampDays = (v: unknown) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n >= 1 ? Math.min(n, MAX_DAYS) : DEFAULT_DAYS; };

export interface SharedReport { title: string; organisation: string; savedAt: string; expiresAt: string; sheets: Sheet[] }

/** The report behind a link, or null when the link is unknown, expired or switched off. */
export async function openShare(db: Db, token: string, now = new Date()): Promise<SharedReport | null> {
  if (!/^[A-Za-z0-9_-]{40,64}$/.test(token)) return null;
  const share = await db.collection(SHARES).findOne({ tokenHash: hashToken(token) });
  if (!share || share.revokedAt || String(share.expiresAt) <= now.toISOString()) return null;
  const snap = await db.collection(SNAPSHOTS).findOne({ snapshotId: share.snapshotId, scopeType: share.scopeType, scopeId: share.scopeId }, { projection: { _id: 0, title: 1, organisation: 1, createdAt: 1, sheets: 1, kind: 1 } });
  if (!snap || !isShareable(snap.kind as Kind)) return null;
  return { title: String(snap.title), organisation: String(snap.organisation), savedAt: String(snap.createdAt), expiresAt: String(share.expiresAt), sheets: (snap.sheets ?? []) as Sheet[] };
}
