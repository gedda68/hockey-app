// app/api/admin/members/[id]/set-auth/route.ts
// Admin endpoint to create, reset, or update auth credentials for a member.

import { auditedRoute } from "@/lib/audit/auditedRoute";
import { legacyAssignmentsOf } from "@/lib/access/memberLegacy";
import { syncMatrixHoldingsForGrant, syncMatrixHoldingsForRemoval } from "@/lib/access/legacySync";
import { areaGuard, memberRecordGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/middleware";
import {
  assertMemberInSessionScope,
  type MemberScopeDoc,
} from "@/lib/auth/memberRouteScope";
import {
  generateUsername,
  hashPassword,
  generateRandomPassword,
} from "@/lib/auth/username";
import { newTempPassword } from "@/lib/auth/accountServer";
import { bumpOp } from "@/lib/auth/sessionVersion";
import type { UserRole } from "@/lib/types/roles";
import { ObjectId } from "mongodb";

async function POST_handler(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const __areaDenied = await areaGuard("members", "POST", { need: "A" });
  if (__areaDenied) return __areaDenied;

  {
    const __m = await params;
    const __recDenied = await memberRecordGuard(__m.id, "E");
    if (__recDenied) return __recDenied;
  }

  try {
    const { response: authRes } = await requirePermission(request, "member.edit");
    if (authRes) return authRes;

    const session = await getSession();
    if (!session) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const { id } = await params;

    let memberId: ObjectId;
    try {
      memberId = new ObjectId(id);
    } catch {
      return NextResponse.json(
        { error: "Invalid member ID" },
        { status: 400 }
      );
    }

    const body = await request.json();
    const {
      action,
      role,
      password,
      forcePasswordChange,
    }: {
      action: "create" | "reset" | "update-role";
      role?: UserRole;
      password?: string;
      forcePasswordChange?: boolean;
    } = body;

    if (!action) {
      return NextResponse.json(
        { error: "action is required (create | reset | update-role)" },
        { status: 400 }
      );
    }

    const client = await clientPromise;
    const db = client.db();

    // Load member document
    const member = await db.collection("members").findOne({ _id: memberId });

    if (!member) {
      return NextResponse.json({ error: "Member not found" }, { status: 404 });
    }

    const scope = await assertMemberInSessionScope(request, member as MemberScopeDoc);
    if (scope) return scope;

    const firstName =
      member.personalInfo?.firstName || member.firstName || "user";
    const lastName =
      member.personalInfo?.lastName || member.lastName || "unknown";

    // ── CREATE ────────────────────────────────────────────────────────────────
    if (action === "create") {
      if (member.auth?.username) {
        return NextResponse.json(
          {
            error:
              "Member already has an account. Use 'reset' to change password.",
          },
          { status: 409 }
        );
      }

      const username = await generateUsername(firstName, lastName, db);
      const plainPassword = password || newTempPassword();
      const passwordHash = await hashPassword(plainPassword);
      const shouldForceChange = forcePasswordChange !== false; // default true

      await db.collection("members").updateOne(
        { _id: memberId },
        {
          $set: {
            auth: {
              username,
              passwordHash,
              role: (role as UserRole) || "player",
              forcePasswordChange: shouldForceChange,
              createdAt: new Date().toISOString(),
              lastLogin: null,
            },
          },
        }
      );

      console.log("✅ Created auth for member:", username);

      await syncMatrixHoldingsForGrant(
        db,
        String(member.memberId),
        legacyAssignmentsOf({ ...member, auth: { ...(member.auth ?? {}), role: role || "player" } }),
      );

      return NextResponse.json({
        success: true,
        action: "create",
        username,
        tempPassword: plainPassword,
        role: role || "player",
        forcePasswordChange: shouldForceChange,
      });
    }

    // ── RESET ─────────────────────────────────────────────────────────────────
    if (action === "reset") {
      if (!member.auth?.username) {
        return NextResponse.json(
          {
            error:
              "Member does not have an account yet. Use 'create' to set one up.",
          },
          { status: 400 }
        );
      }

      const plainPassword = password || newTempPassword();
      const passwordHash = await hashPassword(plainPassword);

      await db.collection("members").updateOne(
        { _id: memberId },
        {
          $set: {
            "auth.passwordHash": passwordHash,
            "auth.forcePasswordChange": true,
            "auth.passwordResetAt": new Date().toISOString(),
          },
          ...bumpOp("member"), // an administrator's reset signs the person out everywhere
        }
      );

      console.log("✅ Reset password for member:", member.auth.username);

      return NextResponse.json({
        success: true,
        action: "reset",
        username: member.auth.username,
        tempPassword: plainPassword,
        forcePasswordChange: true,
      });
    }

    // ── UPDATE-ROLE ───────────────────────────────────────────────────────────
    if (action === "update-role") {
      if (!role) {
        return NextResponse.json(
          { error: "role is required for update-role action" },
          { status: 400 }
        );
      }

      if (!member.auth?.username) {
        return NextResponse.json(
          { error: "Member does not have an account. Use 'create' first." },
          { status: 400 }
        );
      }

      await db.collection("members").updateOne(
        { _id: memberId },
        { $set: { "auth.role": role }, $inc: { roleVersion: 1 } }
      );

      // Keep the matrix in step: end what the old login role gave, add what the new one gives.
      const before = legacyAssignmentsOf(member);
      const after = legacyAssignmentsOf({ ...member, auth: { ...(member.auth ?? {}), role } });
      await syncMatrixHoldingsForRemoval(db, String(member.memberId), before, after, session.userId ?? "admin");
      await syncMatrixHoldingsForGrant(db, String(member.memberId), after);

      console.log(
        "✅ Updated role for member:",
        member.auth.username,
        "→",
        role
      );

      return NextResponse.json({
        success: true,
        action: "update-role",
        username: member.auth.username,
        role,
      });
    }

    return NextResponse.json(
      { error: `Unknown action: ${action}` },
      { status: 400 }
    );
  } catch (error: unknown) {
    console.error("💥 set-auth error:", error);
    return NextResponse.json(
      { error: "Failed to update member auth" },
      { status: 500 }
    );
  }
}

export const POST = auditedRoute(POST_handler);
