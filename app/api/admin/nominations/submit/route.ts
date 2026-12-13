/**
 * POST /api/admin/nominations/submit
 *
 * Submit a nomination against a NominationWindow with full eligibility enforcement.
 * Supports self-nominations and third-party nominations.
 *
 * Body:
 *   windowId          — required
 *   nomineeId         — memberId or userId of the nominee
 *   nomineeType       — "member" | "user"
 *   nominatedBy       — userId of nominator (optional — if absent, assumes self-nomination)
 *   nominatedByName   — display name of nominator
 *   statement         — required if window.requiresStatement
 *   preferredGrade    — for grade-pref windows only
 *   notes             — optional
 */

import { areaGuard } from "@/lib/access/enforce";
import { createNominationFee, notifyFeeDue } from "@/lib/nominations/feeStore";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import type { NominationWindow, EligibilitySnapshot } from "@/types/nominations";
import { isWindowOpen } from "@/types/nominations";
import { evaluateEligibility } from "@/lib/nominations/evaluateEligibility";
import { loanForWindow } from "@/lib/pool/loans";
import { loadEligibilityFacts } from "@/lib/nominations/eligibilityFacts";

async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("teams", "POST");
  if (areaDenied) return areaDenied;

  try {
    const nom = await requirePermission(request, "selection.nominate");
    if (!nom.response) {
      /* ok */
    } else {
      const reg = await requirePermission(request, "registration.manage");
      if (!reg.response) {
        /* ok */
      } else {
        const sel = await requirePermission(request, "selection.manage");
        if (sel.response) return sel.response;
      }
    }

    const session = await getSession();
    if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

    const body = await request.json() as {
      windowId: string;
      nomineeId: string;
      nomineeType: "member" | "user";
      nominatedBy?: string;
      nominatedByName?: string;
      statement?: string;
      preferredGrade?: string;
      notes?: string;
    };

    const { windowId, nomineeId, nomineeType, statement, preferredGrade, notes } = body;

    if (!windowId || !nomineeId || !nomineeType) {
      return NextResponse.json(
        { error: "windowId, nomineeId, and nomineeType are required" },
        { status: 400 }
      );
    }

    const client = await clientPromise;
    const db = client.db(dbName());

    // ── Resolve window ─────────────────────────────────────────────────────────
    const win = await db.collection("nomination_windows").findOne({ windowId }) as NominationWindow | null;
    if (!win) return NextResponse.json({ error: "Nomination window not found" }, { status: 404 });

    // Nominating someone else is staff work for the club or association that owns the window.
    const selfNominating = session.userId === nomineeId || session.memberId === nomineeId;
    if (!selfNominating && session.role !== "super-admin") {
      const scope = await requireResourceAccess(request, win.scopeType, win.scopeId);
      if (scope.response) return scope.response;
    }

    if (!isWindowOpen(win)) {
      return NextResponse.json(
        { error: `Nominations for "${win.title}" are not currently open` },
        { status: 409 }
      );
    }

    // ── Statement check ────────────────────────────────────────────────────────
    if (win.requiresStatement && !statement?.trim()) {
      return NextResponse.json(
        { error: "A nomination statement is required for this window" },
        { status: 400 }
      );
    }

    // ── Resolve nominee and run the one eligibility rule set ───────────────────
    const loaded = await loadEligibilityFacts(db, win, nomineeType, nomineeId);
    if (!loaded) return NextResponse.json({ error: "Nominee not found" }, { status: 404 });
    const { nominee, facts } = loaded;

    const nomineeName = nomineeType === "user"
      ? `${nominee.firstName ?? ""} ${nominee.lastName ?? ""}`.trim() || nominee.username
      : `${nominee.personalInfo?.firstName ?? ""} ${nominee.personalInfo?.lastName ?? ""}`.trim();
    const dateOfBirth: string = facts.dateOfBirth ?? "";
    const seasonYear = parseInt(win.seasonYear, 10);

    const result = evaluateEligibility(win, facts, "nominate");
    const eligibility: EligibilitySnapshot = result.snapshot;
    if (!result.eligible) {
      return NextResponse.json(
        { error: result.blocks.map((b) => b.message).join("; "), blocks: result.blocks, warnings: result.warnings, eligibility },
        { status: 422 },
      );
    }

    // ── Duplicate check ────────────────────────────────────────────────────────
    const duplicate = await db.collection("rep_nominations").findOne({
      windowId,
      nomineeId,
      status: { $nin: ["withdrawn"] },
    });
    if (duplicate) {
      return NextResponse.json(
        { error: "Nominee already has an active nomination for this window" },
        { status: 409 }
      );
    }

    // ── Determine status ───────────────────────────────────────────────────────
    // Third-party: nominator is different from nominee
    const nominatedBy     = body.nominatedBy ?? session.userId;
    const nominatedByName = body.nominatedByName ?? session.name;
    const isSelfNomination =
      nominatedBy === nomineeId ||
      nominatedBy === session.userId && (session.userId === nomineeId || session.memberId === nomineeId);

    const initialStatus = isSelfNomination ? "pending" : "pending-acceptance";

    // A player on loan from another association's pool is marked, so selectors can see where they come from.
    const loan = nomineeType === "member" ? loanForWindow(nominee, win) : null;

    const now = new Date().toISOString();
    const nomination = {
      nominationId: `nom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      windowId,

      // Legacy rep-team compat fields
      season:    win.seasonYear,
      ageGroup:  win.ageGroup ?? "",
      clubId:    win.scopeId,
      clubName:  win.scopeName,

      // Nominee
      nomineeId,
      nomineeName,
      nomineeType,
      memberId:   nomineeType === "member" ? nomineeId : undefined,
      memberName: nomineeName,

      dateOfBirth,
      ageAtSeason: dateOfBirth
        ? seasonYear - new Date(dateOfBirth).getFullYear()
        : 0,

      // Nominator
      nominatedBy,
      nominatedByName,
      ...(initialStatus === "pending-acceptance" ? {} : { nomineeAccepted: true }),

      // Content
      ...(statement?.trim()    ? { statement: statement.trim() }           : {}),
      ...(preferredGrade?.trim() ? { preferredGrade: preferredGrade.trim() } : {}),
      ...(notes?.trim()        ? { notes: notes.trim() }                   : {}),

      // Eligibility audit
      eligibilityChecks: eligibility,
      ...(result.warnings.length ? { eligibilityWarnings: result.warnings } : {}),

      ...(loan ? { loan: { poolId: loan.poolId, fromAssociationId: loan.fromAssociationId ?? "", fromAssociationName: loan.fromAssociationName ?? "" } } : {}),

      status: initialStatus,
      nominatedAt: now,
      updatedAt: now,
    };

    // A window fee is billed to the nominee now; approval waits until it is paid or waived.
    const feeDoc = win.fee
      ? await createNominationFee(db, { fee: win.fee, memberId: nomineeId, nominationId: nomination.nominationId, windowId, windowTitle: win.title, seasonYear: win.seasonYear, scopeType: win.scopeType, scopeId: win.scopeId, by: session.userId })
      : null;
    await db.collection("rep_nominations").insertOne({ ...nomination, ...(feeDoc ? { fee: feeDoc } : {}) });

    if (feeDoc) await notifyFeeDue(db, nomineeId, feeDoc, win.title, win.scopeName, win.scopeType === "club" ? win.scopeId : undefined);

    return NextResponse.json(
      { ...nomination, ...(feeDoc ? { fee: feeDoc } : {}), _id: undefined },
      { status: 201 }
    );

  } catch (error: unknown) {
    console.error("POST /api/admin/nominations/submit error:", error);
    return NextResponse.json({ error: "Failed to submit nomination" }, { status: 500 });
  }
}

export const POST = auditedRoute(POST_handler);
