// lib/health/clubReport.ts — loads a club's records and runs the data-quality and compliance checks.
import type { Db } from "mongodb";
import { memberBelongsToClubFilter } from "@/lib/rosters/memberClubQuery";
import { assessClub, type ClubHealth } from "@/lib/health/clubHealth";
import { guardianIdsFor } from "@/lib/access/guardians";
import { needsGuardian } from "@/lib/chat/rules";
import { assessCompliance } from "@/lib/health/compliance";

export async function buildClubHealth(db: Db, clubId: string): Promise<ClubHealth> {
  const [members, teams, openIncidents, holders] = await Promise.all([
    db.collection("members").find(memberBelongsToClubFilter(clubId), { projection: { memberId: 1, personalInfo: 1, address: 1, country: 1, contact: 1, emergencyContacts: 1, membership: 1, status: 1, roles: 1, blueCard: 1, family: 1 } }).limit(5000).toArray(),
    db.collection("teams").find({ clubId, status: { $ne: "archived" } }, { projection: { teamId: 1, name: 1, displayName: 1, roster: 1 } }).limit(500).toArray(),
    db.collection("club_incidents").countDocuments({ clubId, status: { $ne: "closed" } }),
    db.collection("members").find({ roleHoldings: { $elemMatch: { orgId: clubId, roleKey: { $in: ["club:head-coach", "club:assistant-coach", "club:team-manager"] } } } }, { projection: { roleHoldings: 1, memberId: 1, personalInfo: 1 } }).limit(2000).toArray(),
  ]);
  const memberIds = members.map((m) => String(m.memberId));
  const coachIds = new Set(holders.map((h) => String(h._id)));
  const [credentials, consents, privacyRequests, incidents] = await Promise.all([
    db.collection("member_credentials").find({ clubId, status: { $in: ["verified", "pending"] } }, { projection: { memberId: 1, memberName: 1, kind: 1, scheme: 1, label: 1, status: 1, expiresOn: 1, createdAt: 1 } }).limit(5000).toArray(),
    db.collection("guardian_consents").find({ memberId: { $in: memberIds } }).limit(5000).toArray(),
    db.collection("privacy_requests").find({ clubId }).limit(1000).toArray(),
    db.collection("privacy_incidents").find({ clubId }).limit(200).toArray(),
  ]);
  const staff = holders.map((h) => { const m = members.find((x) => String(x._id) === String(h._id)); return m ? { memberId: String(m.memberId), name: `${m.personalInfo?.firstName ?? ""} ${m.personalInfo?.lastName ?? ""}`.trim() } : null; }).filter((x): x is { memberId: string; name: string } => !!x);
  void coachIds;
  const extra = assessCompliance({ credentials, staff, members, consents, privacyRequests, incidents });
  const staffHoldings = holders.flatMap((h) => ((h.roleHoldings ?? []) as Record<string, unknown>[]).filter((x) => x.orgId === clubId));
  // Under-16s chat can't place anywhere: nobody on record it could invite with them.
  const chatNoGuardian = new Set<string>();
  for (const m of members) {
    if (!needsGuardian(m.personalInfo?.dateOfBirth)) continue;
    if (!(await guardianIdsFor(db, m)).length) chatNoGuardian.add(String(m.memberId));
  }
  return assessClub({ members, teams, openIncidents, staffHoldings, extra, chatNoGuardian });
}
