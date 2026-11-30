// /api/admin/onboarding
//   POST  create an association or club, its first administrator and its starting positions in one step.
//         Super-admins can create anything; an association's administrators can create clubs and sub-associations beneath it.
//         The new administrator's one-time password is returned once and never stored in clear or written to the audit log.
//         Selection policy and fees are inherited from the parent body, so nothing is copied.
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import bcrypt from "bcryptjs";
import clientPromise from "@/lib/mongodb";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { deriveAssociationLevelAndHierarchy } from "@/lib/domain/associationHierarchy";
import { DEFAULT_ASSOCIATION_POSITIONS } from "@/lib/db/schemas/association.schema";
import { CLUB_POSITIONS, adminRoleFor, defaultUsername, oneTimePassword, validateOnboard, type OnboardInput } from "@/lib/onboarding/rules";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const str = (v: unknown) => (typeof v === "string" ? v.trim() : "");

async function POST_handler(request: NextRequest) {
  const b = (await request.json().catch(() => ({}))) as Doc;
  const kind = b.kind === "association" ? "association" : "club";
  const denied = await areaGuard("settings", "POST");
  if (denied) return denied;
  const auth = await requirePermission(request, kind === "club" ? "club.create" : "association.create");
  if (auth.response) return auth.response;
  const user = auth.user;

  const admin = (b.admin ?? {}) as Doc;
  const input: OnboardInput = {
    kind, name: str(b.name), id: str(b.id).toLowerCase(), code: str(b.code) || undefined, parentAssociationId: str(b.parentAssociationId) || undefined,
    primaryColor: str(b.primaryColor) || undefined, secondaryColor: str(b.secondaryColor) || undefined, accentColor: str(b.accentColor) || undefined, logoUrl: str(b.logoUrl) || undefined,
    admin: { firstName: str(admin.firstName), lastName: str(admin.lastName), email: str(admin.email).toLowerCase(), username: str(admin.username).toLowerCase() || undefined },
  };
  const problems = validateOnboard(input);
  if (problems.length) return NextResponse.json({ error: problems[0], problems }, { status: 400 });

  // Where in the hierarchy: a club must have a parent; a root association is for super-admins only.
  if (input.parentAssociationId) {
    const scope = await requireResourceAccess(request, "association", input.parentAssociationId);
    if (scope.response) return scope.response;
  } else if (user.role !== "super-admin") {
    return NextResponse.json({ error: "Only a platform administrator can create a top-level association" }, { status: 403 });
  }

  const db = (await clientPromise).db(dbName());
  const parent = input.parentAssociationId ? ((await db.collection("associations").findOne({ associationId: input.parentAssociationId })) as Doc | null) : null;
  if (input.parentAssociationId && !parent) return NextResponse.json({ error: "That parent association wasn't found" }, { status: 404 });

  // Everything that can clash is checked before anything is written.
  const taken = kind === "club"
    ? await db.collection("clubs").findOne({ $or: [{ id: input.id }, { slug: input.id }] })
    : await db.collection("associations").findOne({ $or: [{ associationId: input.id }, { code: input.code }, { slug: input.id }] });
  if (taken) return NextResponse.json({ error: kind === "club" ? "A club already uses that web address" : "An association already uses that id or code" }, { status: 409 });
  const username = input.admin.username ?? defaultUsername(input.id);
  const existingByEmail = (await db.collection("users").findOne({ email: input.admin.email })) as Doc | null;
  if (!existingByEmail && (await db.collection("users").findOne({ username }))) return NextResponse.json({ error: "That username is taken. Choose another." }, { status: 409 });

  const now = new Date();
  const iso = now.toISOString();
  const colors = { primary: input.primaryColor ?? "#06054e", secondary: input.secondaryColor ?? "#FFD700", accent: input.accentColor ?? "#ffffff" };
  const onboarding = { startedAt: iso, createdBy: user.userId, via: "onboarding" };
  const role = adminRoleFor(kind);
  let orgDoc: Doc;
  let associationId: string | null;
  if (kind === "club") {
    associationId = input.parentAssociationId!;
    orgDoc = { id: input.id, name: input.name, slug: input.id, parentAssociationId: associationId, colors, ...(input.logoUrl ? { logo: input.logoUrl } : {}), committeePositions: CLUB_POSITIONS, feeSchedule: [], active: true, memberSequence: 0, onboarding, createdAt: iso, updatedAt: iso };
    await db.collection("clubs").insertOne(orgDoc);
  } else {
    const { level, hierarchy } = await deriveAssociationLevelAndHierarchy(db, input.parentAssociationId, { childAssociationId: input.id });
    associationId = input.id;
    orgDoc = {
      associationId: input.id, code: input.code, name: input.name, slug: input.id, ...(input.parentAssociationId ? { parentAssociationId: input.parentAssociationId } : {}), level, hierarchy,
      positions: DEFAULT_ASSOCIATION_POSITIONS, fees: [], feeSchedule: [], status: "active",
      settings: { requiresApproval: false, autoApproveReturningPlayers: true, allowMultipleClubs: true, seasonStartMonth: 1, seasonEndMonth: 12, requiresClearance: false, requiresInsurance: true, requiresMedicalInfo: true, requiresEmergencyContact: true },
      branding: { primaryColor: colors.primary, secondaryColor: colors.secondary, accentColor: colors.accent, ...(input.logoUrl ? { logoUrl: input.logoUrl } : {}) },
      onboarding, createdAt: now, updatedAt: now,
    };
    await db.collection("associations").insertOne(orgDoc);
  }

  // The first administrator: an existing login is given the role; a new one gets a one-time password.
  let password: string | null = null;
  try {
    const grant = { role, scopeType: kind, scopeId: input.id, grantedAt: iso, grantedBy: user.userId, active: true };
    if (existingByEmail) {
      await db.collection("users").updateOne({ userId: existingByEmail.userId }, { $push: { roles: grant }, $set: { updatedAt: now } } as never);
    } else {
      password = oneTimePassword(randomBytes(14));
      await db.collection("users").insertOne({
        userId: `user-${username}`, username, email: input.admin.email, firstName: input.admin.firstName, lastName: input.admin.lastName,
        roles: [grant], role, clubId: kind === "club" ? input.id : null, associationId, assignedTeams: [], linkedMembers: [], status: "active", emailVerified: false,
        passwordHash: await bcrypt.hash(password, 10), forcePasswordChange: true, loginAttempts: 0, lockedUntil: null, lastLogin: null, createdAt: now, updatedAt: now, createdBy: user.userId,
      });
    }
  } catch (e) {
    // Roll the organisation back so a failed login doesn't leave a half-made club behind.
    await db.collection(kind === "club" ? "clubs" : "associations").deleteOne(kind === "club" ? { id: input.id } : { associationId: input.id });
    console.error("onboarding: first administrator failed", e);
    return NextResponse.json({ error: "Couldn't create the first administrator, so nothing was created. Try again." }, { status: 500 });
  }

  try {
    await logPlatformAudit({ userId: user.userId, userEmail: user.email, category: "onboarding", action: "onboard", resourceType: kind, resourceId: input.id, summary: `${kind === "club" ? "Club" : "Association"} ${input.name} onboarded`, after: { parent: input.parentAssociationId ?? null, admin: existingByEmail ? "existing login granted the role" : "new login created" } });
  } catch { /* the organisation stands even if logging fails */ }

  return NextResponse.json({
    kind, id: input.id, name: input.name, url: `/${kind === "club" ? `clubs/${input.id}` : `associations/${input.id}`}`,
    admin: { username: existingByEmail ? existingByEmail.username : username, email: input.admin.email, role, existingLogin: !!existingByEmail, oneTimePassword: password },
    next: kind === "club"
      ? [{ label: "Fill committee positions", href: `/admin/clubs/${input.id}/edit` }, { label: "Set fees", href: `/admin/clubs/${input.id}/fees` }]
      : [{ label: "Fill positions", href: `/admin/associations/${input.id}/positions` }, { label: "Set fees", href: `/admin/associations/${input.id}/fees` }],
  }, { status: 201 });
}

export const POST = auditedRoute(POST_handler);
