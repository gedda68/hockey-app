// PATCH /api/admin/credentials/[id]  { action: "verify" | "reject" | "withdraw", reason? }
// GET   /api/admin/credentials/[id]  full record (owner and verifying office only)

import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/middleware";
import { transition, retainUntil, type Kind, type VerifyAction, type Stored } from "@/lib/credentials/rules";
import { loadLadder, isOwner, verifierGuard } from "@/lib/credentials/access";
import { notifyMember } from "@/lib/exemptions/notify";

type Params = { params: Promise<{ id: string }> };
const ACTIONS: VerifyAction[] = ["verify", "reject", "withdraw"];

async function PATCH_handler(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("training", "PATCH");
  if (areaDenied) return areaDenied;

  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { id } = await params;
  const body = (await request.json().catch(() => ({}))) as { action?: VerifyAction; reason?: string; grantLevelKey?: string };
  if (!body.action || !ACTIONS.includes(body.action)) return NextResponse.json({ error: "Unknown action" }, { status: 400 });

  const db = (await clientPromise).db(dbName());
  const c = await db.collection("member_credentials").findOne({ credentialId: id });
  if (!c) return NextResponse.json({ error: "Credential not found" }, { status: 404 });

  const own = isOwner(session, c);
  let isVerifier = false;
  if (body.action !== "withdraw") {
    const denied = await verifierGuard(session, c);
    if (denied) return denied;
    isVerifier = true;
  }
  const t = transition(c.status as Stored, body.action, { isOwner: own, isVerifier, reason: body.reason, basis: c.basis });
  if (!t.ok) return NextResponse.json({ error: t.error }, { status: 409 });

  // The verifying office may recognise a different level from the one claimed (higher or lower), from the ladder.
  let grant: { levelKey: string; levelLabel: string; levelRank: number } | null = null;
  if (body.action === "verify" && body.grantLevelKey && c.kind !== "safety" && body.grantLevelKey !== c.levelKey) {
    const level = (await loadLadder(db, String(c.associationId), c.kind as Kind)).find((l) => l.key === body.grantLevelKey);
    if (!level) return NextResponse.json({ error: "That level is not on the ladder" }, { status: 422 });
    if (!(body.reason ?? "").trim()) return NextResponse.json({ error: "Say why a different level is recognised" }, { status: 422 });
    grant = { levelKey: level.key, levelLabel: level.label, levelRank: level.rank };
  }

  const now = new Date();
  const step = { action: body.action, by: session.userId, byName: session.name, at: now.toISOString(), ...(body.reason?.trim() ? { reason: body.reason.trim() } : {}), ...(grant ? { grantedLevel: grant.levelKey } : {}) };
  // Evidence is kept while the credential is in force and for a year after it lapses, is rejected or withdrawn.
  const keepUntil = t.status === "verified" ? (c.expiresOn ? retainUntil(new Date(c.expiresOn)) : null) : retainUntil(now);
  const res = await db.collection("member_credentials").findOneAndUpdate(
    { credentialId: id, status: c.status },
    { $set: { status: t.status, updatedAt: now.toISOString(), ...(grant ? { ...grant, label: String(c.label).replace(/: .*?( \(|$)/, `: ${grant.levelLabel}$1`) } : {}), ...(t.status === "verified" ? { verifiedBy: session.userId, verifiedByName: session.name, verifiedAt: now.toISOString() } : {}), ...(t.status === "rejected" ? { rejectedReason: body.reason?.trim() } : {}), ...(keepUntil ? { retainUntil: keepUntil } : {}) }, $push: { steps: step as never } },
    { returnDocument: "after" },
  );
  if (!res) return NextResponse.json({ error: "Someone else just acted on this credential. Reload and check." }, { status: 409 });
  if (keepUntil) await db.collection("credential_evidence").updateMany({ credentialId: id }, { $set: { retainUntil: keepUntil } });

  if (!own && t.status !== "withdrawn") {
    await notifyMember(db, c.memberId, {
      key: `cred:${id}:${t.status}`, title: "Credential " + (t.status === "verified" ? "verified" : "not accepted"), clubId: c.clubId,
      message: t.status === "verified" ? `${c.label} was verified.` : `${c.label} was not accepted: ${body.reason?.trim()}`,
    });
  }
  return NextResponse.json({ ...res, _id: undefined });
}

async function GET_handler(request: NextRequest, { params }: Params) {
  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const { id } = await params;
  const db = (await clientPromise).db(dbName());
  const c = await db.collection("member_credentials").findOne({ credentialId: id });
  if (!c) return NextResponse.json({ error: "Credential not found" }, { status: 404 });
  if (!isOwner(session, c)) {
    const denied = await verifierGuard(session, c);
    if (denied) return denied;
  }
  return NextResponse.json({ ...c, _id: undefined });
}

export const PATCH = auditedRoute(PATCH_handler);
export const GET = GET_handler;
