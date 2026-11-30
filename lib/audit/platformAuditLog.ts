// lib/audit/platformAuditLog.ts
// Append-only audit trail for competitions, season competitions, tournaments, fees, umpire payments, fixtures (B6).

import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";

export type PlatformAuditCategory =
  | "protection"
  | "draft"
  | "onboarding"
  | "competition"
  | "season_competition"
  | "tournament"
  | "fee_rules"
  | "umpire_payment"
  | "fixture"
  | "result"
  | "ladder"
  | "team_lineage"
  | "competition_awards"
  | "venue"
  | "communication_hub"
  | "volunteer_duty_roster"
  | "deletion"
  | "change";

export interface PlatformAuditEntry {
  auditId: string;
  timestamp: string;
  userId: string;
  userEmail?: string;
  category: PlatformAuditCategory;
  action: string;
  resourceType: string;
  resourceId: string;
  summary: string;
  before?: unknown;
  after?: unknown;
  metadata?: Record<string, unknown>;
  /** Organisation the change belongs to (from the route), so history can be shown per association / club. */
  scope?: { associationId?: string; clubId?: string };
  /** Organisation of the person who made the change. */
  actorScope?: { associationId?: string; clubId?: string; role?: string };
}

export async function logPlatformAudit(
  entry: Omit<PlatformAuditEntry, "auditId" | "timestamp">,
): Promise<void> {
  try {
    const client = await clientPromise;
    const db = client.db(dbName());
    const doc: PlatformAuditEntry = {
      auditId: `pa-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    await db.collection("platform_audit_log").insertOne(doc);
  } catch (e) {
    console.error("platform audit log failed:", e);
  }
}
