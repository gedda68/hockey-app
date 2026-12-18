/* eslint-disable @typescript-eslint/no-explicit-any */
// lib/nominations/eligibilityFacts.ts
// Loads the facts evaluateEligibility needs from the database.

import { findActiveRegistrations, seasonKeys } from "@/lib/registrations/activeRegistrations";
import type { Db } from "mongodb";
import type { NominationWindow } from "@/types/nominations";
import type { CredentialLike } from "@/lib/credentials/rules";
import { loadLadder } from "@/lib/credentials/access";
import { associationFor } from "@/lib/credentials/windowRequirements";
import { suspensionsInForce } from "@/lib/suspensions/store";
import type { EligibilityFacts } from "@/lib/nominations/evaluateEligibility";

type Doc = Record<string, any>;

export async function loadEligibilityFacts(db: Db, win: NominationWindow, nomineeType: "member" | "user", nomineeId: string): Promise<{ facts: EligibilityFacts; nominee: Doc } | null> {
  const col = nomineeType === "user" ? "users" : "members";
  const idField = nomineeType === "user" ? "userId" : "memberId";
  const nominee = (await db.collection(col).findOne({ [idField]: nomineeId })) as Doc | null;
  if (!nominee) return null;

  const dateOfBirth = nomineeType === "user" ? nominee.dateOfBirth : nominee.personalInfo?.dateOfBirth;
  const gender = nomineeType === "user" ? nominee.gender : nominee.personalInfo?.gender;

  let financial: boolean | null = null;
  if (win.requiresFinancialMembership) {
    const reg = await findActiveRegistrations(db, { [idField]: nomineeId, seasonYear: { $in: seasonKeys(win.seasonYear) } }, { memberId: 1 }, 1);
    financial = reg.length > 0;
    if (!financial && nomineeType === "member") {
      financial = !!(await db.collection("members").findOne({
        memberId: nomineeId, "membership.status": { $in: ["financial", "active"] }, "membership.seasonYear": win.seasonYear,
      }));
    }
  }

  let holdsSameRoleElsewhere = false;
  if (win.positionRole && nomineeType === "member" && win.scopeType === "club") {
    holdsSameRoleElsewhere = !!(await db.collection("members").findOne({
      memberId: nomineeId,
      roles: { $elemMatch: { role: win.positionRole, scopeType: "club", active: true, scopeId: { $ne: win.scopeId } } },
    }));
  }

  let credentials: CredentialLike[] | undefined;
  let accreditationExempt = false;
  let accreditationMinRank: number | undefined;
  if (nomineeType === "member" && (win.requiredAccreditation || win.requiredSafety?.length)) {
    credentials = (await db.collection("member_credentials").find({ memberId: nomineeId }).toArray()) as unknown as CredentialLike[];
    if (win.requiredAccreditation) {
      const ladder = await loadLadder(db, await associationFor(db, win.scopeType, win.scopeId), "coach");
      accreditationMinRank = ladder.find((l) => l.key === win.requiredAccreditation?.minLevelKey)?.rank;
    }
    accreditationExempt = !!(await db.collection("selection_exemptions").findOne({ memberId: nomineeId, windowId: win.windowId, covers: "accreditation", status: { $in: ["approved", "appeal-upheld"] } }));
  }

  // A recorded suspension (tribunal outcome) in force today for what this window is about.
  let suspendedByRecord = false;
  if (nomineeType === "member") {
    const playing = win.category === "rep-team" || win.category === "grade-pref";
    suspendedByRecord = (await suspensionsInForce(db, [nomineeId], playing ? "playing" : "coaching")).has(nomineeId);
  }

  const status = String(nominee.membership?.status ?? nominee.status?.state ?? "").toLowerCase();
  return {
    nominee,
    facts: {
      dateOfBirth, gender, financial,
      banned: nominee.status?.banned === true,
      suspended: suspendedByRecord || status === "suspended" || nominee.status?.suspended === true,
      member: nomineeType === "member" ? nominee : null,
      holdsSameRoleElsewhere,
      credentials,
      accreditationExempt,
      accreditationMinRank,
    },
  };
}
