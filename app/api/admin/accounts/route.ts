// GET /api/admin/accounts — the logins an administrator may see (their own organisation and everything below
// it), what they may do to each, and the clean-up lists: members without a login, logins to link, leavers.
import type { Document } from "mongodb";
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import {
  actionsFor, canManageAccount, normaliseAccountState, reconcile, roleRank, assignableRoles, type Person,
} from "@/lib/auth/accountRules";
import { getAuthSettings } from "@/lib/auth/authSettings";
import { attemptKey } from "@/lib/auth/lockout";
import { lockedKeys } from "@/lib/auth/loginAttempts";
import {
  clubIdsInScope, countActiveSuperAdmins, superAdminCover, personOfActor, personOfMember, personOfUser, requireAccountAdmin,
} from "@/lib/auth/accountServer";

export const dynamic = "force-dynamic";

const ALL_ROLES = [
  "super-admin", "association-admin", "assoc-committee", "assoc-coach", "assoc-selector", "assoc-registrar", "assoc-competition",
  "media-marketing", "club-admin", "club-committee", "registrar", "coach", "manager", "team-selector", "umpire",
  "technical-official", "volunteer", "player", "parent", "member",
];

export async function GET(request: NextRequest) {
  const db = await getDatabase();
  const ctx = await requireAccountAdmin(db);
  if (ctx instanceof NextResponse) return ctx;
  const { actor, tree } = ctx;
  const me = personOfActor(actor);
  const q = (request.nextUrl.searchParams.get("q") ?? "").trim().toLowerCase();
  const includeDeleted = request.nextUrl.searchParams.get("deleted") === "1";

  const clubs = clubIdsInScope(tree, actor);
  const [users, loginMembers, allMembers, superCount, settings] = await Promise.all([
    db.collection("users").find({}, { projection: { passwordHash: 0, passwordResetToken: 0 } }).limit(10000).toArray(),
    db.collection("members").find({ "auth.username": { $exists: true, $ne: null } }, {
      projection: { memberId: 1, personalInfo: 1, contact: 1, clubId: 1, membership: 1, associationId: 1, status: 1, "auth.username": 1, "auth.role": 1, "auth.status": 1, "auth.lastLogin": 1 },
    }).toArray(),
    db.collection("members").find(clubs ? { $or: [{ clubId: { $in: [...clubs] } }, { "membership.clubId": { $in: [...clubs] } }] } : {}, {
      projection: { memberId: 1, personalInfo: 1, contact: 1, clubId: 1, membership: 1, status: 1, "auth.username": 1, "auth.status": 1, auth: 1 },
    }).toArray(),
    countActiveSuperAdmins(db),
    getAuthSettings(db),
  ]);

  const memberByObjectId = new Map(allMembers.map((m) => [String(m._id), m]));
  const nameOfMember = (m: Document) => `${m?.personalInfo?.firstName ?? ""} ${m?.personalInfo?.lastName ?? ""}`.trim();

  const visible = (p: Person) =>
    actor.role === "super-admin" || (p.userId === actor.userId && p.kind === "user") || canManageAccount(tree, me, p, { action: "update" }).ok;

  const rows: (Record<string, unknown> & { role: string; name: string })[] = [];
  for (const u of users) {
    const person = personOfUser(u);
    if (!visible(person)) continue;
    const state = normaliseAccountState(u.status);
    if (state === "deleted" && !includeDeleted) continue;
    const linked = u.memberId ? memberByObjectId.get(String(u.memberId)) : null;
    rows.push({
      kind: "user", id: person.id, username: u.username, name: `${u.firstName ?? ""} ${u.lastName ?? ""}`.trim() || u.username,
      email: u.email ?? "", role: u.role ?? "member", clubId: u.clubId ?? null, associationId: u.associationId ?? null, state,
      lastLogin: u.lastLogin ?? null, memberId: linked ? linked.memberId : u.memberId ? String(u.memberId) : null, memberName: linked ? nameOfMember(linked) : null,
      isSelf: person.userId === actor.userId, twoStep: !!u.twoStep?.enabledAt,
      actions: actionsFor(tree, me, { ...person, state }, superCount <= 1 && u.role === "super-admin"),
    });
  }
  for (const m of loginMembers) {
    const person = personOfMember(m);
    if (!visible(person)) continue;
    const state = normaliseAccountState(m.auth?.status);
    if (state === "deleted" && !includeDeleted) continue;
    rows.push({
      kind: "member", id: person.id, username: m.auth.username, name: nameOfMember(m), email: m.contact?.primaryEmail ?? m.contact?.email ?? "",
      role: m.auth?.role ?? "member", clubId: person.clubId, associationId: m.associationId ?? null, state, lastLogin: m.auth?.lastLogin ?? null,
      memberId: m.memberId ?? null, memberName: nameOfMember(m), isSelf: false, twoStep: !!m.auth?.twoStep?.enabledAt,
      actions: actionsFor(tree, me, { ...person, state }),
    });
  }
  // Who is locked out right now (too many wrong passwords).
  const locks = await lockedKeys(db, rows.map((r) => attemptKey({ kind: r.kind as "user" | "member", id: String(r.id) }, "")));
  for (const r of rows) {
    const until = locks.get(attemptKey({ kind: r.kind as "user" | "member", id: String(r.id) }, ""));
    r.locked = !!until;
    r.lockedUntil = until ? until.toISOString() : null;
  }
  const filtered = q ? rows.filter((r) => `${r.username} ${r.name} ${r.email} ${r.role}`.toLowerCase().includes(q)) : rows;
  filtered.sort((a, b) => roleRank(b.role) - roleRank(a.role) || String(a.name).localeCompare(String(b.name)));

  // Clean-up lists look only at what this administrator can manage.
  const scopedUsers = users.filter((u) => visible(personOfUser(u)));
  const report = reconcile(scopedUsers, allMembers, { juniorLoginAge: settings.juniorLoginAge });

  return NextResponse.json({
    accounts: filtered.slice(0, 500),
    total: filtered.length,
    report: { ...report, membersWithoutLogin: report.membersWithoutLogin.slice(0, 300), needGuardian: report.needGuardian.slice(0, 300) },
    counts: { membersWithoutLogin: report.membersWithoutLogin.length, needGuardian: report.needGuardian.length },
    roles: assignableRoles(actor.role, ALL_ROLES),
    me: { role: actor.role, canEditSettings: actor.role === "super-admin" },
    ...(actor.role === "super-admin" ? { superAdmins: await superAdminCover(db) } : {}),
  });
}
