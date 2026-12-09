// lib/officiating/refreshAllocated.ts — when officials are allocated to a match, bring their notifications up to date
// straight away, so the allocation reaches their inbox (and email, SMS or push if they've switched those on)
// without waiting for the hourly job or for them to open the app.
import type { Db } from "mongodb";
import { refreshForMember } from "@/lib/notifications/engine";

type Doc = Record<string, unknown>;

export async function refreshAllocatedOfficials(db: Db, umpireIds: string[], now: Date = new Date()): Promise<number> {
  const ids = [...new Set(umpireIds.map((x) => x.trim()).filter(Boolean))].slice(0, 20);
  if (!ids.length) return 0;
  try {
    const reg = (await db.collection("association_official_register").find({ $or: [{ memberId: { $in: ids } }, { umpireNumber: { $in: ids } }] }, { projection: { memberId: 1 } }).toArray()) as Doc[];
    const members = [...new Set([...reg.map((r) => String(r.memberId ?? "")), ...ids].filter(Boolean))];
    let n = 0;
    for (const m of members) { try { await refreshForMember(db, m, now, true); n++; } catch (e) { console.error("refresh allocated official failed:", e); } }
    return n;
  } catch (e) {
    console.error("refreshAllocatedOfficials failed:", e);
    return 0;
  }
}
