// app/api/auth/me/route.ts
// GET: current session as a user object for the client.
// PATCH: update own staff account name, email, phone (session cookie refreshed).

import { ObjectId } from "mongodb";
import { accessForSession } from "@/lib/access/memberAccess";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { attachSessionCookie, getSession, type SessionData } from "@/lib/auth/session";
import { refreshStaleSession } from "@/lib/auth/sessionFreshness";
import { getDatabase } from "@/lib/mongodb";
import {
  activePersonaKeyFromSession,
  buildPersonaOptions,
} from "@/lib/auth/sessionPersona";
import { requirePermission } from "@/lib/auth/middleware";
import { escapeRegex } from "@/lib/utils/regex";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { accountStateForSession } from "@/lib/auth/accountGate";
import { canSignIn } from "@/lib/auth/accountRules";
import { childrenOf } from "@/lib/access/guardians";
import { menuFacts } from "@/lib/member/menuFacts";
import type { MenuFacts } from "@/lib/member/menuFactsRules";
import { officiatingStatus, type OfficiatingStatus } from "@/lib/member/officialStatus";

const PatchMeSchema = z.object({
  firstName: z.string().trim().min(1).max(80),
  lastName: z.string().trim().min(1).max(80),
  email: z.string().trim().email().max(200),
  phone: z.union([z.string().trim().max(40), z.null()]).optional(),
});

export async function GET() {
  try {
    const stored = await getSession();

    if (!stored) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    // A login that has been disabled or deleted is signed out here, so the page notices straight away.
    let readOnly = false;
    try {
      const accountState = await accountStateForSession(await getDatabase(), stored);
      if (!canSignIn(accountState)) {
        return NextResponse.json({ error: "Account is not active" }, { status: 401 });
      }
      readOnly = accountState === "restricted";
    } catch (e) {
      console.error("[auth/me] account state check failed:", e);
    }

    // A role may have been ended or granted since this session was issued: bring it up to date.
    let session = stored;
    let reissue = false;
    try {
      const fresh = await refreshStaleSession(await getDatabase(), stored);
      session = fresh.session;
      reissue = fresh.changed;
    } catch (e) {
      console.error("[auth/me] freshness check failed:", e);
    }

    // The persona list is a convenience: if building it fails (odd role data on an imported member, say)
    // the person must still be recognised, so fall back to no extra personas instead of failing the call.
    let personas: Awaited<ReturnType<typeof buildPersonaOptions>> = [];
    let activePersonaKey: string | undefined;
    let access: Awaited<ReturnType<typeof accessForSession>> | null = null;
    let lastPersonaKey: string | undefined;
    let family: { hasChildren: boolean } | undefined;
    let officiating: OfficiatingStatus | undefined;
    let facts: MenuFacts | undefined;
    try {
      const db = await getDatabase();
      personas = await buildPersonaOptions(db, session);
      activePersonaKey = activePersonaKeyFromSession(session);
      access = await accessForSession(db, session);
      // Only people recorded as a parent/guardian are offered the family pages.
      try {
        const me = await resolveSessionMemberId(db, session);
        family = { hasChildren: me ? (await childrenOf(db, me)).length > 0 : false };
        if (me) officiating = await officiatingStatus(db, me);
        if (me) facts = await menuFacts(db, session, me);
      } catch { /* leave undefined: the pages stay visible */ }
      if (session.memberId && ObjectId.isValid(String(session.memberId))) {
        const m = await db.collection("members").findOne({ _id: new ObjectId(String(session.memberId)) }, { projection: { "preferences.lastPersonaKey": 1 } });
        const k = (m as any)?.preferences?.lastPersonaKey;
        if (typeof k === "string") lastPersonaKey = k;
      }
      if (!lastPersonaKey && session.staffUser && session.userId) {
        const u = await db.collection("users").findOne({ userId: session.userId }, { projection: { "preferences.lastPersonaKey": 1 } });
        const k = (u as any)?.preferences?.lastPersonaKey;
        if (typeof k === "string") lastPersonaKey = k;
      }
    } catch (e) {
      console.error("[auth/me] persona/access list failed:", e);
    }

    // Does this association have clubs or associations reporting to it? (decides which menu groups it gets)
    let orgBelow: { clubs: number; associations: number } | undefined;
    if (session.associationId) {
      try {
        const db = await getDatabase();
        const [clubs, associations] = await Promise.all([
          db.collection("clubs").countDocuments({ parentAssociationId: session.associationId }),
          db.collection("associations").countDocuments({ parentAssociationId: session.associationId }),
        ]);
        orgBelow = { clubs, associations };
      } catch (e) {
        console.error("[auth/me] org below failed:", e);
      }
    }

    const res = NextResponse.json({
      user: {
        userId: session.userId,
        memberId: session.memberId || null,
        username: session.username || "",
        remembered: !!session.remember,
        readOnly,
        sessionIssuedAt: ((session as unknown as { iat?: unknown }).iat as number | undefined) ?? null,
        email: session.email || "",
        firstName:
          session.firstName || session.name?.split(" ")[0] || "",
        lastName:
          session.lastName || session.name?.split(" ").slice(1).join(" ") || "",
        name: session.name,
        role: session.role,
        scopedRoles: session.scopedRoles ?? [],
        associationId: session.associationId ?? null,
        associationLevel: session.associationLevel ?? null,
        clubId: session.clubId ?? null,
        clubSlug: session.clubSlug ?? null,
        clubName: session.clubName ?? null,
        forcePasswordChange: session.forcePasswordChange || false,
        portalSubdomain: session.portalSubdomain ?? null,
        activePersonaKey,
        lastPersonaKey,
        family,
        officiating,
        menuFacts: facts,
        orgBelow,
        personas,
        access,
      },
    });
    if (reissue) await attachSessionCookie(res, session);
    return res;
  } catch (e) {
    console.error("[auth/me] failed:", e);
    return NextResponse.json({ error: "Session error" }, { status: 500 });
  }
}

export async function PATCH(request: NextRequest) {
  const { response: permRes } = await requirePermission(request, "profile.edit");
  if (permRes) return permRes;

  const session = await getSession();
  if (!session?.userId) {
    return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  const parsed = PatchMeSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid fields", details: parsed.error.flatten() },
      { status: 400 },
    );
  }

  const { firstName, lastName, email, phone } = parsed.data;
  const emailNorm = email.trim().toLowerCase();

  try {
    const db = await getDatabase();
    const existing = await db.collection("users").findOne({ userId: session.userId });
    if (!existing) {
      return NextResponse.json({ error: "User not found" }, { status: 404 });
    }

    const prevEmail = String(existing.email ?? "").trim().toLowerCase();
    if (emailNorm !== prevEmail) {
      const dup = await db.collection("users").findOne({
        userId: { $ne: session.userId },
        email: { $regex: new RegExp(`^${escapeRegex(emailNorm)}$`, "i") },
      });
      if (dup) {
        return NextResponse.json({ error: "That email is already in use" }, { status: 409 });
      }
    }

    const name = `${firstName} ${lastName}`.trim();
    const $set: Record<string, unknown> = {
      firstName,
      lastName,
      name,
      email: email.trim(),
      updatedAt: new Date().toISOString(),
    };
    if (phone !== undefined) {
      $set.phone = phone;
    }

    await db.collection("users").updateOne({ userId: session.userId }, { $set });

    const nextSession: SessionData = {
      ...session,
      firstName,
      lastName,
      name,
      email: email.trim(),
    };

    const res = NextResponse.json({ ok: true, firstName, lastName, email: email.trim() });
    await attachSessionCookie(res, nextSession);
    return res;
  } catch (e) {
    console.error("PATCH /api/auth/me:", e);
    return NextResponse.json({ error: "Server error" }, { status: 500 });
  }
}
