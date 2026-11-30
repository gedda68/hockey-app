// lib/privacy/access.ts — who may work a privacy request.
import { NextResponse } from "next/server";
import type { SessionData } from "@/lib/auth/session";
import { assertScopeMatch } from "@/lib/auth/scopeGuard";
import { HANDLER_ROLES } from "@/lib/privacy/rules";

/** null when this person handles requests for the subject's organisation. */
export async function guardHandler(session: SessionData | null, req: { clubId?: string }): Promise<NextResponse | null> {
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  if (!(HANDLER_ROLES as readonly string[]).includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  if (session.role === "super-admin") return null;
  if (!req.clubId) return NextResponse.json({ error: "This person has no club, so only a platform administrator can handle the request." }, { status: 403 });
  return assertScopeMatch(session, "club", req.clubId);
}
