// /api/admin/accounts/handover
//   GET   handovers you are part of or oversee, the organisations you may hand over, and who could take over each
//   POST  { orgKind, orgId, toUserId, fromUserId?, reason? }  ask someone to take over as administrator
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { getFreshSession } from "@/lib/auth/sessionFreshness";
import { loadOrgTree } from "@/lib/auth/accountServer";
import { loadOrgRefs } from "@/lib/auth/orgAdmins";
import { orgRelation, type OrgTree } from "@/lib/auth/accountRules";
import { activeAdmins, successorProblem, type AdminUser, type OrgKind } from "@/lib/auth/adminHandover";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { listHandovers, startHandover, type Actor } from "@/lib/auth/adminHandoverServer";

async function requireActor(): Promise<Actor | null> {
  const s = await getFreshSession();
  if (!s) return null;
  return { userId: s.userId, username: s.username, name: s.name, email: s.email, memberId: s.memberId ? String(s.memberId) : null, role: s.role, clubId: s.clubId ?? null, associationId: s.associationId ?? null, kind: "user", id: s.userId };
}
const orgOf = (kind: OrgKind, id: string) => (kind === "club" ? { clubId: id } : { associationId: id });
const user = (u: Record<string, any>): AdminUser & { email?: string } => ({ userId: String(u.userId), role: String(u.role ?? ""), status: u.status, associationId: u.associationId ?? null, clubId: u.clubId ?? null, email: u.email }); // eslint-disable-line @typescript-eslint/no-explicit-any
const nameOf = (u: Record<string, any>) => `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || String(u.username ?? u.userId); // eslint-disable-line @typescript-eslint/no-explicit-any

export async function GET() {
  const actor = await requireActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const db = await getDatabase();
  const tree: OrgTree = await loadOrgTree(db);
  const inScope = (h: { orgKind: OrgKind; orgId: string }) => actor.role === "association-admin" && orgRelation(tree, actor, orgOf(h.orgKind, h.orgId)) !== "outside";
  const handovers = await listHandovers(db, actor, inScope);

  // Organisations this person may hand over: their own (if they administer it) and, for a super admin or association above, those below.
  let orgs: { kind: OrgKind; id: string; name: string; admins: { userId: string; name: string }[]; forced: boolean; candidates: { userId: string; name: string; role: string }[] }[] = [];
  if (actor.role === "super-admin" || actor.role === "association-admin" || actor.role === "club-admin") {
    const refs = await loadOrgRefs(db);
    const users = await db.collection("users").find({ $or: [{ role: { $in: ["association-admin", "club-admin"] } }, { associationId: { $ne: null } }, { clubId: { $ne: null } }] }, { projection: { passwordHash: 0, twoStep: 0, passwordHistory: 0 } }).limit(5000).toArray();
    const mine = (k: OrgKind, id: string) => (k === "club" ? actor.clubId === id : !actor.clubId && actor.associationId === id);
    for (const r of refs) {
      const admins = activeAdmins(users.map(user), r.kind, r.id);
      const mineIsAdmin = admins.some((a) => a.userId === actor.userId) && mine(r.kind, r.id);
      const reach = actor.role === "super-admin" || (actor.role === "association-admin" && orgRelation(tree, actor, orgOf(r.kind, r.id)) === "below");
      if (!mineIsAdmin && !reach) continue;
      const first = admins[0];
      const forced = !mineIsAdmin;
      if (forced && !first) continue; // nobody to replace
      const candidates = users.filter((u) => successorProblem(user(u), r.kind, r.id, first?.userId ?? actor.userId) === null).map((u) => ({ userId: String(u.userId), name: nameOf(u), role: String(u.role ?? "") })).slice(0, 200);
      orgs.push({ kind: r.kind, id: r.id, name: r.name, forced, admins: admins.map((a) => ({ userId: a.userId, name: nameOf(users.find((u) => u.userId === a.userId) ?? {}) })), candidates });
    }
    orgs = orgs.sort((a, b) => a.name.localeCompare(b.name)).slice(0, 400);
  }
  return NextResponse.json({ me: { userId: actor.userId, role: actor.role }, handovers, orgs });
}

async function POST_handler(request: NextRequest) {
  const actor = await requireActor();
  if (!actor) return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
  const b = await request.json().catch(() => ({}));
  const orgKind: OrgKind = b.orgKind === "club" ? "club" : "association";
  const orgId = String(b.orgId ?? ""), toUserId = String(b.toUserId ?? "");
  if (!orgId || !toUserId) return NextResponse.json({ error: "Choose the organisation and who should take over." }, { status: 400 });
  const db = await getDatabase();
  const tree = await loadOrgTree(db);
  const r = await startHandover(db, tree, actor, { orgKind, orgId, toUserId, fromUserId: typeof b.fromUserId === "string" ? b.fromUserId : undefined, reason: typeof b.reason === "string" ? b.reason : undefined });
  return r.ok ? NextResponse.json({ ok: true, handover: r.handover }, { status: 201 }) : NextResponse.json({ error: r.error }, { status: r.status });
}

export const POST = auditedRoute(POST_handler);
