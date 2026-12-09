// lib/member/officialStatus.ts — decides whether the officials and pay items appear in a member's menu.
import type { Db } from "mongodb";

export interface OfficiatingStatus {
  /** On an association's umpire register or technical officials register. */
  isOfficial: boolean;
  /** Is, or has been, paid for anything: an official, or owed for a service. */
  paid: boolean;
}

export async function officiatingStatus(db: Db, memberId: string): Promise<OfficiatingStatus> {
  const [reg, techReg] = await Promise.all([
    db.collection("association_official_register").findOne({ memberId, isActive: { $ne: false } }, { projection: { umpireNumber: 1 } }),
    db.collection("technical_official_register").findOne({ memberId, isActive: { $ne: false } }, { projection: { _id: 1 } }),
  ]);
  if (reg || techReg) return { isOfficial: true, paid: true };
  const ids = [memberId];
  const [line, service] = await Promise.all([
    db.collection("umpire_match_payment_lines").findOne({ payeePersonId: { $in: ids } }, { projection: { _id: 1 } }),
    db.collection("payee_service_lines").findOne({ payeePersonId: { $in: ids }, status: { $ne: "cancelled" } }, { projection: { _id: 1 } }),
  ]);
  // A match pay line means they officiated, so the duties page stays for them even if they have left the register.
  return { isOfficial: !!line, paid: !!(line || service) };
}

/** Menu items for people who aren't officials stay hidden; an unknown status leaves them visible. */
export function hiddenOfficiatingHrefs(s: OfficiatingStatus | undefined): string[] {
  if (!s) return [];
  return [...(s.isOfficial ? [] : ["/admin/my-duties"]), ...(s.paid ? [] : ["/admin/my-pay"])];
}
