// lib/officiating/centralAccess.ts
// Only a super administrator runs the central payment system: it pays people on behalf of several associations.

import { NextRequest, NextResponse } from "next/server";
import { requireAuth } from "@/lib/auth/middleware";

export async function requireCentralPayer(request: NextRequest) {
  const { user, response } = await requireAuth(request);
  if (response) return { user, response } as const;
  if (user.role !== "super-admin") {
    return { user, response: NextResponse.json({ error: "Only a super administrator can run central umpire payments" }, { status: 403 }) } as const;
  }
  return { user } as const;
}

/** Display names for person ids, from the officials registers. */
export async function namesForPeople(db: import("mongodb").Db, personIds: string[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!personIds.length) return out;
  const rows = await db.collection("association_official_register")
    .find({ $or: [{ memberId: { $in: personIds } }, { umpireNumber: { $in: personIds } }] }, { projection: { memberId: 1, umpireNumber: 1, displayName: 1 } })
    .toArray();
  for (const r of rows) {
    for (const k of [String(r.memberId ?? ""), String(r.umpireNumber ?? "")]) {
      if (k && !out.has(k) && r.displayName) out.set(k, String(r.displayName));
    }
  }
  return out;
}
