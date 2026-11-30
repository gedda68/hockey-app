// lib/exemptions/access.ts — who may see and decide an exemption request.
import { NextResponse } from "next/server";
import type { SessionData } from "@/lib/auth/session";
import { guardNominationDecision, DECIDER_ROLES } from "@/lib/nominations/decisionScope";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const isRequester = (s: SessionData, ex: Doc) =>
  ex.createdBy === s.userId || (!!s.memberId && ex.memberId === s.memberId) || ex.memberId === s.userId;

/** null when this person is a reviewer for the request's organisation (and is not the requester). */
export async function reviewerGuard(s: SessionData, ex: Doc): Promise<NextResponse | null> {
  if (isRequester(s, ex)) return NextResponse.json({ error: "You can't review your own request" }, { status: 403 });
  return guardNominationDecision(s, { clubId: ex.scopeType === "club" ? ex.scopeId : ex.clubId, nomineeId: ex.memberId, memberId: ex.memberId },
    ex.scopeId ? { scopeType: ex.scopeType, scopeId: ex.scopeId } : null);
}

export const canReviewAtAll = (role: string) => (DECIDER_ROLES as readonly string[]).includes(role);
