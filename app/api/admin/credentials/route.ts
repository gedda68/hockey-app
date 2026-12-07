// POST /api/admin/credentials  (multipart: kind, levelKey | scheme, issuedOn, expiresOn?, memberId?, associationId?, files[])
// GET  /api/admin/credentials  ?memberId=&kind=&status=
//
// Coach accreditation, umpire level and safety requirements. Evidence is private (see lib/evidence/files);
// the association's verifying office confirms each credential. Clubs see the result but can't change it.

import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { requirePermission } from "@/lib/auth/middleware";
import { assertScopeMatch } from "@/lib/auth/scopeGuard";
import { DECIDER_ROLES } from "@/lib/nominations/decisionScope";
import { BASIS_LABEL, KIND_LABEL, type Basis, SAFETY_SCHEMES, VERIFIER_ROLES, effectiveStatus, levelOf, validateLodge, type Kind } from "@/lib/credentials/rules";
import { loadLadder, isOwner } from "@/lib/credentials/access";
import { prepareEvidence, isPrepared } from "@/lib/evidence/files";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("training", "POST");
  if (areaDenied) return areaDenied;

  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });

  const form = await request.formData().catch(() => null);
  if (!form) return NextResponse.json({ error: "Send the credential as a form with the proof attached" }, { status: 400 });
  const str = (k: string) => String(form.get(k) ?? "").trim();
  const files = form.getAll("files").filter((f): f is File => typeof f !== "string" && f.size > 0);

  const db = (await clientPromise).db(dbName());
  const memberId = str("memberId") || session.memberId || "";
  if (!memberId) return NextResponse.json({ error: "No member to lodge this for" }, { status: 400 });
  const member = await db.collection("members").findOne({ memberId });
  if (!member) return NextResponse.json({ error: "Member not found" }, { status: 404 });
  const clubId = String(member.membership?.clubId ?? member.clubId ?? "");

  const onBehalf = memberId !== session.memberId && memberId !== session.userId;
  if (onBehalf) {
    if (!(DECIDER_ROLES as readonly string[]).includes(session.role)) return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    if (session.role !== "super-admin") {
      const g = await assertScopeMatch(session, "club", clubId);
      if (g) return g;
    }
  }

  // The association whose ladder and verifying office apply: the club's parent, else the one named.
  const club = clubId ? await db.collection("clubs").findOne({ $or: [{ id: clubId }, { slug: clubId }] }) : null;
  const associationId = String(club?.parentAssociationId ?? str("associationId") ?? "");
  if (!associationId) return NextResponse.json({ error: "No association found to verify this credential" }, { status: 409 });

  const kind = str("kind") as Kind;
  const ladder = await loadLadder(db, associationId, kind);
  const input = { kind, levelKey: str("levelKey"), scheme: str("scheme"), issuedOn: str("issuedOn"), expiresOn: str("expiresOn") || undefined, evidenceCount: files.length, basis: str("basis") || "accreditation", statement: str("statement"), origin: str("origin") };
  const problems = validateLodge(input, ladder);
  if (problems.length) return NextResponse.json({ error: problems.join(". "), problems }, { status: 422 });

  const credentialId = `cr-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
  const now = new Date();
  const prepared = await prepareEvidence(files, { credentialId }, session.userId, now);
  if (!isPrepared(prepared)) return NextResponse.json({ error: prepared.error }, { status: 422 });

  const level = kind === "safety" ? undefined : levelOf(ladder, input.levelKey);
  const scheme = kind === "safety" ? SAFETY_SCHEMES.find((s) => s.key === input.scheme) : undefined;
  const doc = {
    credentialId, memberId, memberName: `${member.personalInfo?.firstName ?? ""} ${member.personalInfo?.lastName ?? ""}`.trim(),
    clubId, associationId, kind,
    ...(level ? { levelKey: level.key, levelLabel: level.label, levelRank: level.rank } : {}),
    ...(scheme ? { scheme: scheme.key, schemeLabel: scheme.label } : {}),
    basis: input.basis, ...(input.basis !== "accreditation" ? { statement: input.statement.trim(), ...(input.origin ? { origin: input.origin } : {}), claimedLevelKey: level?.key } : {}),
    label: scheme ? scheme.label : `${KIND_LABEL[kind]}: ${level?.label}${input.basis !== "accreditation" ? ` (${BASIS_LABEL[input.basis as Basis].toLowerCase()})` : ""}`,
    issuedOn: input.issuedOn, ...(input.expiresOn ? { expiresOn: input.expiresOn } : {}),
    evidence: prepared.meta, status: "pending",
    steps: [{ action: "lodge", by: session.userId, byName: session.name, at: now.toISOString() }],
    createdBy: session.userId, createdAt: now.toISOString(), updatedAt: now.toISOString(),
  };
  if (prepared.blobs.length) await db.collection("credential_evidence").insertMany(prepared.blobs as never[]);
  await db.collection("member_credentials").insertOne(doc);
  return NextResponse.json({ ...doc, _id: undefined }, { status: 201 });
}

async function GET_handler(request: NextRequest) {
  const auth = await requirePermission(request, "profile.view");
  if (auth.response) return auth.response;
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const url = new URL(request.url);
  const q: Doc = {};
  for (const k of ["memberId", "kind", "status"]) { const v = url.searchParams.get(k); if (v) q[k] = v; }

  const db = (await clientPromise).db(dbName());
  const mine = [{ createdBy: session.userId }, ...(session.memberId ? [{ memberId: session.memberId }] : [])];
  const scope: Doc[] = [...mine];
  if (session.role === "super-admin") scope.length = 0;
  else {
    if (session.associationId) scope.push({ associationId: session.associationId });
    if (session.clubId) scope.push({ clubId: session.clubId });
  }
  const rows = (await db.collection("member_credentials").find(scope.length ? { ...q, $or: scope } : q).sort({ createdAt: -1 }).limit(300).toArray()) as Doc[];

  const now = new Date();
  const out = rows.map((c) => {
    const own = isOwner(session, c);
    const verifier = (VERIFIER_ROLES[c.kind as Kind] ?? []).includes(session.role);
    const effective = effectiveStatus(c as never, now);
    // A club sees the result (level, status, dates) but not the evidence or the verifier's notes.
    if (!own && !verifier) return { credentialId: c.credentialId, memberId: c.memberId, memberName: c.memberName, kind: c.kind, label: c.label, levelRank: c.levelRank, expiresOn: c.expiresOn, status: effective };
    return { ...c, _id: undefined, effectiveStatus: effective };
  });
  return NextResponse.json({ credentials: out, total: out.length });
}

export const POST = auditedRoute(POST_handler);
export const GET = GET_handler;
