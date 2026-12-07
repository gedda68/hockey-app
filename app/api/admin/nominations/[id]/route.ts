/**
 * PATCH  /api/admin/nominations/[id]
 *   action: "accept"              → approve nomination, auto-create role_request if position nom
 *   action: "reject"              → reject with required notes
 *   action: "reopen"              → restore a rejected / withdrawn nomination to pending
 *   action: "withdraw"            → nominator / nominee withdraws
 *   action: "accept-third-party"  → nominee accepts a nomination made on their behalf
 *   action: "decline-third-party" → nominee declines, moves to withdrawn
 *   action: "finalise-rep-team"   → selector marks the whole age group/window as finalised
 *
 * DELETE /api/admin/nominations/[id]  — remove (draft / pending only)
 */

import { areaGuard } from "@/lib/access/enforce";
import { feeBlock, onWithdraw } from "@/lib/nominations/fee";
import { currentFee } from "@/lib/nominations/feeStore";
import { assertScopeMatch } from "@/lib/auth/scopeGuard";
import { archiveDelete } from "@/lib/audit/archiveDelete";
import { dbName } from "@/lib/dbName";
import { grantRelease } from "@/lib/members/sharing";
import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/middleware";
import type { Nomination, DecideNominationRequest, NominationWindow } from "@/types/nominations";
import type { RoleAssignment, ScopeType } from "@/lib/types/roles";
import { ROLE_DEFINITIONS } from "@/lib/types/roles";
import { evaluateEligibility } from "@/lib/nominations/evaluateEligibility";
import { loadEligibilityFacts } from "@/lib/nominations/eligibilityFacts";
import { conflictBetween } from "@/lib/selection/conflictFacts";
import { guardNominationDecision } from "@/lib/nominations/decisionScope";

type Params = { params: Promise<{ id: string }> };

function nominationFilter(id: string) {
  return ObjectId.isValid(id) ? { _id: new ObjectId(id) } : { nominationId: id };
}

// ── PATCH ─────────────────────────────────────────────────────────────────────
export async function PATCH(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("teams", "PATCH");
  if (areaDenied) return areaDenied;

  try {
    const { response: authRes } = await requirePermission(
      request,
      "profile.view",
    );
    if (authRes) return authRes;

    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

    const { id } = await params;
    const body = await request.json() as DecideNominationRequest & {
      notes?: string;
      nominatedBy?: string;
      status?: string;
      isShadow?: boolean;
      squadOrder?: number;
      withdrawalInfo?: { reason: string; note?: string; withdrawnAt: string };
    };
    const { action } = body;

    const client = await clientPromise;
    const db = client.db(dbName());

    const nom = await db.collection("rep_nominations").findOne(nominationFilter(id)) as Nomination | null;
    if (!nom) return NextResponse.json({ error: "Nomination not found" }, { status: 404 });

    const now = new Date().toISOString();
    const update: Record<string, unknown> = { updatedAt: now };

    // The window says which organisation owns this nomination; decisions are limited to it.
    const win = nom.windowId
      ? await db.collection("nomination_windows").findOne({ windowId: nom.windowId }) as NominationWindow | null
      : null;
    // Nobody decides on their own child, relative or household member (club-mates are fine here: clubs decide their own).
    const decide = async () => {
      const denied = await guardNominationDecision(session, nom, win);
      if (denied) return denied;
      const why = await conflictBetween(db, session.memberId ?? "", String(nom.memberId ?? nom.nomineeId ?? ""), { clubMates: false });
      if (why.length) return NextResponse.json({ error: `You have a conflict of interest with this nominee (${why.join(", ")}). Ask another selector or administrator.`, conflict: why }, { status: 403 });
      return null;
    };

    // ── Field-patch path: no action, no status — update squad fields directly ──
    if (!action && body.status === undefined) {
      const denied = await decide();
      if (denied) return denied;
      if (body.isShadow !== undefined) update.isShadow = body.isShadow;
      if (body.squadOrder !== undefined) update.squadOrder = body.squadOrder;
      if (body.withdrawalInfo !== undefined) update.withdrawalInfo = body.withdrawalInfo;
      if (body.notes !== undefined) update.notes = body.notes;
      if (Object.keys(update).length === 1) {
        // Only updatedAt — nothing to do
        return NextResponse.json({ error: "No fields to update" }, { status: 400 });
      }
      await db.collection("rep_nominations").updateOne(nominationFilter(id), { $set: update });
      const result = await db.collection("rep_nominations").findOne(nominationFilter(id));
      return NextResponse.json({ ...result, _id: (result as any)?._id?.toString() });
    }

    // Setting a status directly is no longer accepted: it skipped every check. Use an action.
    if (!action && body.status) {
      return NextResponse.json(
        { error: 'Direct status changes are not supported. Send an action: "accept", "reject", "withdraw" or "reopen".' },
        { status: 400 },
      );
    }

    if (!action) {
      return NextResponse.json({ error: "action is required" }, { status: 400 });
    }

    // ── Accept ─────────────────────────────────────────────────────────────────
    if (action === "accept") {
      const denied = await decide();
      if (denied) return denied;

      // A nomination fee has to be paid (or waived) before approval.
      const fee = await currentFee(db, (nom as { fee?: import("@/lib/nominations/fee").NominationFee }).fee);
      const feeProblem = feeBlock(fee);
      if (feeProblem) return NextResponse.json({ error: feeProblem, fee }, { status: 409 });

      // Re-check at decision time: facts change between nomination and approval (card expired, suspension, fee).
      if (win && nom.nomineeId && (nom.nomineeType === "user" || nom.nomineeType === "member")) {
        const loaded = await loadEligibilityFacts(db, win, nom.nomineeType, nom.nomineeId);
        if (loaded) {
          const check = evaluateEligibility(win, loaded.facts, "decide");
          if (!check.eligible) {
            return NextResponse.json(
              { error: check.blocks.map((b) => b.message).join("; "), blocks: check.blocks, warnings: check.warnings, blueCard: check.blueCard },
              { status: 422 },
            );
          }
        }
      }

      update.status          = "accepted";
      update.reviewedBy      = session.userId;
      update.reviewedByName  = session.name;
      update.reviewerRole    = session.role;
      update.reviewedAt      = now;
      if (body.reviewNotes) update.reviewNotes = body.reviewNotes;

      // Auto-assign role for position nominations
      if (win?.positionRole && nom.nomineeId) {
        const roleDef = ROLE_DEFINITIONS[win.positionRole as keyof typeof ROLE_DEFINITIONS];
        const targetCollection = nom.nomineeType === "user" ? "users" : "members";
        const idField          = nom.nomineeType === "user" ? "userId" : "memberId";

        const assignment: RoleAssignment = {
          role:         win.positionRole as any,
          scopeType:    win.scopeType as ScopeType,
          scopeId:      win.scopeId,
          scopeName:    win.scopeName,
          grantedAt:    now,
          grantedBy:    session.userId,
          seasonYear:   win.seasonYear,
          notes:        `Auto-assigned via nomination ${nom.nominationId}`,
          active:       true,
          ...(win.seasonYear && roleDef?.seasonalRegistration
            ? { expiresAt: `${win.seasonYear}-12-31T23:59:59.000Z` }
            : {}),
        };

        await db.collection(targetCollection).updateOne(
          { [idField]: nom.nomineeId },
          { $push: { roles: assignment as any }, $inc: { roleVersion: 1 } }
        );

        update.roleAssignedAt = now;
      }
    }

    // ── Reject ─────────────────────────────────────────────────────────────────
    else if (action === "reject") {
      const denied = await decide();
      if (denied) return denied;
      if (!body.reviewNotes?.trim()) {
        return NextResponse.json({ error: "reviewNotes is required when rejecting" }, { status: 400 });
      }

      update.status          = "rejected";
      update.reviewedBy      = session.userId;
      update.reviewedByName  = session.name;
      update.reviewerRole    = session.role;
      update.reviewedAt      = now;
      update.reviewNotes     = body.reviewNotes.trim();
    }

    // ── Reopen (restore a rejected / withdrawn nomination to the review queue) ──
    else if (action === "reopen") {
      const denied = await decide();
      if (denied) return denied;
      if (!["rejected", "withdrawn"].includes(nom.status)) {
        return NextResponse.json({ error: `Only a rejected or withdrawn nomination can be reopened (this one is "${nom.status}").` }, { status: 409 });
      }
      update.status = "pending";
      update.reopenedBy = session.userId;
      update.reopenedAt = now;
    }

    // ── Withdraw ───────────────────────────────────────────────────────────────
    else if (action === "withdraw") {
      const isSelf = session.userId === nom.nomineeId || session.memberId === nom.nomineeId;
      if (!isSelf) {
        const denied = await decide();
        if (denied) return denied;
      }
      update.status = "withdrawn";
      if (body.withdrawalInfo) update.withdrawalInfo = body.withdrawalInfo;
    }

    // ── Third-party acceptance ─────────────────────────────────────────────────
    else if (action === "accept-third-party") {
      const isSelf = session.userId === nom.nomineeId || session.memberId === nom.nomineeId;
      if (!isSelf) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      if (nom.status !== "pending-acceptance") {
        return NextResponse.json({ error: "Nomination is not awaiting your acceptance" }, { status: 409 });
      }
      update.status           = "pending";  // now in admin review queue
      update.nomineeAccepted  = true;
      update.nomineeAcceptedAt = now;
    }

    // ── Third-party decline ────────────────────────────────────────────────────
    else if (action === "decline-third-party") {
      const isSelf = session.userId === nom.nomineeId || session.memberId === nom.nomineeId;
      if (!isSelf) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
      update.status           = "withdrawn";
      update.nomineeAccepted  = false;
      update.nomineeAcceptedAt = now;
    }

    else {
      return NextResponse.json({ error: `Unknown action: ${action}` }, { status: 400 });
    }

    // A withdrawn nomination stops owing its fee, and a paid refundable one is flagged for refund.
    if ((action === "withdraw" || action === "decline-third-party") && (nom as { fee?: unknown }).fee) {
      const f = await currentFee(db, (nom as { fee?: import("@/lib/nominations/fee").NominationFee }).fee);
      const change = onWithdraw(f, win?.closeDate);
      if (f && change) {
        update.fee = { ...f, status: change.status, ...(change.status === "refund_due" ? { refundDueAt: now } : {}) };
        if (change.status === "cancelled") await db.collection("payments").updateOne({ paymentId: f.paymentId, status: "pending" }, { $set: { status: "cancelled", updatedAt: new Date() } });
      } else if (f && f !== (nom as { fee?: unknown }).fee) update.fee = f;
    }

    await db.collection("rep_nominations").updateOne(nominationFilter(id), { $set: update });
    const result = await db.collection("rep_nominations").findOne(nominationFilter(id));

    // Acceptance is when medical / emergency / blue card details become available to the people who
    // run the team: rep selectors for rep teams, the club for club positions. One season, visible to the member.
    if (action === "accept" && result) {
      const memberKey = String((result as any).memberId ?? ((result as any).nomineeType !== "user" ? (result as any).nomineeId : "") ?? "");
      const seasonYear = parseInt(String((result as any).season ?? new Date().getFullYear()), 10);
      if (memberKey) {
        const clubPosition = (result as any).nominationType === "club-position";
        await grantRelease(db, memberKey, clubPosition
          ? { purpose: "position-acceptance", audience: "club", scopeId: String((result as any).clubId ?? ""), label: `${(result as any).clubName ?? "Club"} position`, seasonYear, source: String((result as any).nominationId ?? "") }
          : { purpose: "rep-selection", audience: "association", scopeId: "*", label: `${(result as any).ageGroup ?? ""} representative team`.trim(), seasonYear, source: String((result as any).nominationId ?? "") },
        ).catch((e) => console.error("grantRelease failed", e));
      }
    }
    return NextResponse.json({ ...result, _id: (result as any)?._id?.toString() });

  } catch (error: unknown) {
    console.error("PATCH /api/admin/nominations/[id] error:", error);
    return NextResponse.json({ error: "Failed to update nomination" }, { status: 500 });
  }
}

// ── DELETE ────────────────────────────────────────────────────────────────────
export async function DELETE(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("teams", "DELETE");
  if (areaDenied) return areaDenied;

  try {
    const reg = await requirePermission(request, "registration.manage");
    if (reg.response) {
      const sel = await requirePermission(request, "selection.manage");
      if (sel.response) return sel.response;
    }

    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

    const { id } = await params;
    const client = await clientPromise;
    const db = client.db(dbName());

    const nom = await db.collection("rep_nominations").findOne(nominationFilter(id)) as Nomination | null;
    if (!nom) return NextResponse.json({ error: "Nomination not found" }, { status: 404 });

    const scopeDenied = await assertScopeMatch(session, "club", String((nom as { clubId?: string }).clubId ?? ""));
    if (scopeDenied) return scopeDenied;

    if (!["pending", "pending-acceptance", "withdrawn"].includes(nom.status)) {
      return NextResponse.json(
        { error: `Cannot delete a nomination with status "${nom.status}"` },
        { status: 409 }
      );
    }

    await archiveDelete(db.collection("rep_nominations"), nominationFilter(id), { reason: "Nomination removed", scope: { type: "club", id: String((nom as { clubId?: string }).clubId ?? "") } });
    return NextResponse.json({ success: true });
  } catch (error: unknown) {
    console.error("DELETE /api/admin/nominations/[id] error:", error);
    return NextResponse.json({ error: "Failed to delete nomination" }, { status: 500 });
  }
}
