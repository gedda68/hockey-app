// lib/auth/middleware.ts
// Permission helpers for API routes — uses the same `session` cookie as lib/auth/session.ts

import { NextRequest, NextResponse } from "next/server";
import { type SessionData } from "@/lib/auth/session";
import { getFreshSession } from "@/lib/auth/sessionFreshness";
import { accountStateForSession } from "@/lib/auth/accountGate";
import { getDatabase } from "@/lib/mongodb";
import { sessionDataToAssignments } from "@/lib/auth/sessionAssignments";
import {
  userCanAccessAssociationResource,
  userCanAccessClubResource,
} from "@/lib/auth/resourceAccessDb";
import type { UserSession } from "@/lib/db/schemas/user";
import type { Permission, UserRole } from "@/lib/types/roles";
import { getEffectivePermissions } from "@/lib/types/roles";

export interface AuthenticatedRequest extends NextRequest {
  user?: UserSession;
}

export async function sessionToUserSession(s: SessionData): Promise<UserSession> {
  const assignments = sessionDataToAssignments(s);
  const perms = getEffectivePermissions(assignments);
  return {
    userId: s.userId,
    email: s.email,
    firstName: s.firstName ?? "",
    lastName: s.lastName ?? "",
    role: s.role as UserRole,
    associationId: s.associationId ?? null,
    clubId: s.clubId ?? null,
    assignedTeams: [],
    linkedMembers: [],
    permissions: [...perms] as string[],
  };
}

/** Load user from the HttpOnly `session` JWT (same as the rest of the app). */
export async function getUserFromRequest(
  _request: NextRequest,
): Promise<UserSession | null> {
  const session = await getFreshSession();
  if (!session) return null;
  return sessionToUserSession(session);
}

/** A restricted login is read-only: answer writes with 403. */
async function restrictedWriteResponse(): Promise<NextResponse | null> {
  try {
    const s = await getFreshSession();
    if (!s) return null;
    if ((await accountStateForSession(await getDatabase(), s)) === "restricted") {
      return NextResponse.json({ error: "This login is restricted to viewing only." }, { status: 403 });
    }
  } catch {
    // never fail a request because of the check
  }
  return null;
}

export async function requireAuth(request: NextRequest): Promise<{
  user: UserSession;
  response?: NextResponse;
}> {
  const user = await getUserFromRequest(request);

  if (user && !["GET", "HEAD", "OPTIONS"].includes(request.method)) {
    const blocked = await restrictedWriteResponse();
    if (blocked) return { user, response: blocked };
  }

  // An administrator who hasn't set up two-step verification can't use the admin APIs yet.
  if (user) {
    const s = await getFreshSession();
    if (s?.twoStepRequired) {
      return { user, response: NextResponse.json({ error: "Set up two-step verification first (open /two-step).", twoStepSetup: true }, { status: 403 }) };
    }
  }

  if (!user) {
    return {
      user: null as unknown as UserSession,
      response: NextResponse.json(
        { error: "Unauthorized - Please log in" },
        { status: 401 },
      ),
    };
  }

  return { user };
}

export async function requirePermission(
  request: NextRequest,
  permission: Permission,
): Promise<{
  user: UserSession;
  response?: NextResponse;
}> {
  const { user, response } = await requireAuth(request);

  if (response) return { user, response };

  if (!(user.permissions as string[]).includes(permission)) {
    return {
      user,
      response: NextResponse.json(
        { error: "Forbidden - Insufficient permissions" },
        { status: 403 },
      ),
    };
  }

  return { user };
}

/** True if the user holds any of the listed permissions. */
export async function requireAnyPermission(
  request: NextRequest,
  permissions: Permission[],
): Promise<{
  user: UserSession;
  response?: NextResponse;
}> {
  const { user, response } = await requireAuth(request);

  if (response) return { user, response };

  const held = user.permissions as string[];
  if (!permissions.some((p) => held.includes(p))) {
    return {
      user,
      response: NextResponse.json(
        { error: "Forbidden - Insufficient permissions" },
        { status: 403 },
      ),
    };
  }

  return { user };
}

export async function requireResourceAccess(
  request: NextRequest,
  resourceType: "association" | "club",
  resourceId: string,
): Promise<{
  user: UserSession;
  response?: NextResponse;
}> {
  const { user, response } = await requireAuth(request);

  if (response) return { user, response };

  const session = await getFreshSession();
  if (!session) {
    return {
      user,
      response: NextResponse.json(
        { error: "Unauthorized - Please log in" },
        { status: 401 },
      ),
    };
  }

  const ok =
    resourceType === "association"
      ? await userCanAccessAssociationResource(session, resourceId)
      : await userCanAccessClubResource(session, resourceId);

  if (ok) {
    return { user };
  }

  return {
    user,
    response: NextResponse.json(
      { error: "Forbidden - You don't have access to this resource" },
      { status: 403 },
    ),
  };
}

export async function requireRole(
  request: NextRequest,
  allowedRoles: string[],
): Promise<{
  user: UserSession;
  response?: NextResponse;
}> {
  const { user, response } = await requireAuth(request);

  if (response) return { user, response };

  if (!allowedRoles.includes(user.role)) {
    return {
      user,
      response: NextResponse.json(
        { error: "Forbidden - Insufficient role" },
        { status: 403 },
      ),
    };
  }

  return { user };
}
