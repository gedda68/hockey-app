// lib/members/changeHistory.ts
// A record of who changed what on a member record, written by the server from the stored record before and after
// (never from what the browser says changed). Sensitive details are recorded as "changed" without their values, so
// the history page itself can't leak them.

import type { Db } from "mongodb";
import { detectChanges } from "@/lib/audit-log";

/** Fields that change all the time or are bookkeeping, not decisions anyone made. */
const IGNORED = /^(_id|updatedAt|updatedBy|createdAt|createdBy|lastLogin|passwordHash|password)$/;
/** Values we never copy into the history: medical, identity numbers, credentials and private notes. */
const HIDDEN = /(medical|allerg|medication|condition|password|token|secret|passport|licen[cs]e|tfn|medicare|bank|account|bsb|cardnumber|wwcc|bluecard|notes?$)/i;

const MAX_VALUE = 200;
const MAX_CHANGES = 60;

export interface RecordedChange { field: string; oldValue: unknown; newValue: unknown; hidden?: boolean }

function clip(v: unknown): unknown {
  if (v === undefined) return null;
  if (typeof v === "string") return v.length > MAX_VALUE ? `${v.slice(0, MAX_VALUE)}…` : v;
  if (v && typeof v === "object") { const s = JSON.stringify(v); return s.length > MAX_VALUE ? `${s.slice(0, MAX_VALUE)}…` : v; }
  return v;
}

export function summariseChanges(before: unknown, after: unknown): RecordedChange[] {
  const strip = (o: unknown) => {
    const out: Record<string, unknown> = {};
    if (o && typeof o === "object") for (const [k, v] of Object.entries(o as Record<string, unknown>)) if (!IGNORED.test(k)) out[k] = v;
    return out;
  };
  const raw = detectChanges(strip(before), strip(after));
  return raw
    .filter((c) => !c.field.split(".").some((seg) => IGNORED.test(seg)))
    .slice(0, MAX_CHANGES)
    .map((c) => (HIDDEN.test(c.field) ? { field: c.field, oldValue: null, newValue: null, hidden: true } : { field: c.field, oldValue: clip(c.oldValue), newValue: clip(c.newValue) }));
}

export interface ChangeActor { userId?: string | null; email?: string | null; name?: string | null }

/** Writes one history entry. Never throws: a failed history write must not undo a saved change. */
export async function recordMemberChange(db: Db, o: { memberId: string; clubId: string; action: "create" | "update" | "delete" | "status_change"; before?: unknown; after?: unknown; actor?: ChangeActor | null; reason?: string }): Promise<boolean> {
  try {
    const changes = o.action === "create" ? [] : summariseChanges(o.before, o.after);
    if (o.action === "update" && !changes.length) return false; // nothing a person would call a change
    await db.collection("member_audit_log").insertOne({
      auditId: `audit-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      timestamp: new Date().toISOString(),
      userId: o.actor?.userId || o.actor?.email || "system",
      ...(o.actor?.name ? { userName: o.actor.name } : {}),
      memberId: o.memberId,
      clubId: o.clubId,
      action: o.action,
      changes,
      ...(o.reason ? { metadata: { reason: o.reason } } : {}),
    });
    return true;
  } catch (e) {
    console.error("member history write failed:", e instanceof Error ? e.message : e);
    return false;
  }
}
