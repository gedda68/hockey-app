// POST /api/admin/accounts/action — restrict, disable, delete (logical), restore, reset password, edit,
// unlink. Every action is checked against the hierarchy and written to the auth_events log.
import { NextRequest, NextResponse } from "next/server";
import { getDatabase } from "@/lib/mongodb";
import { assignableRoles, type AccountAction, type AccountKind } from "@/lib/auth/accountRules";
import { findAccount, onlyAdminOfOrg, performAccountAction, requireAccountAdmin, targetActor } from "@/lib/auth/accountServer";
import { logAuthEvent, rolesOfUserDoc } from "@/lib/auth/authEvents";
import { sendEmail } from "@/lib/email/client";

const ACTIONS: AccountAction[] = ["update", "reset-password", "restrict", "unrestrict", "disable", "enable", "delete", "restore", "unlink", "unlock", "sign-out-everywhere", "reset-two-step"];
const ALL_ROLES = [
  "association-admin", "assoc-committee", "assoc-coach", "assoc-selector", "assoc-registrar", "assoc-competition", "media-marketing",
  "club-admin", "club-committee", "registrar", "coach", "manager", "team-selector", "umpire", "technical-official", "volunteer", "player", "parent", "member",
];
const str = (v: unknown, max = 120) => (typeof v === "string" ? v.trim().slice(0, max) : undefined);

export async function POST(request: NextRequest) {
  const db = await getDatabase();
  const ctx = await requireAccountAdmin(db);
  if (ctx instanceof NextResponse) return ctx;
  const body = await request.json().catch(() => ({}));
  const kind: AccountKind = body.kind === "member" ? "member" : "user";
  const action = body.action as AccountAction;
  const id = String(body.id ?? "");
  if (!id || !ACTIONS.includes(action)) return NextResponse.json({ error: "id and a valid action are required" }, { status: 400 });

  let patch: Record<string, unknown> | undefined;
  let roleChange: { from: string; to: string } | null = null;
  if (action === "update") {
    const account = await findAccount(db, kind, id);
    if (!account) return NextResponse.json({ error: "Login not found" }, { status: 404 });
    patch = {};
    const first = str(body.firstName, 80), last = str(body.lastName, 80), email = str(body.email, 200), phone = str(body.phone, 40);
    if (kind === "user") {
      if (first) patch.firstName = first;
      if (last) patch.lastName = last;
      if (email) {
        if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "That email address isn't valid." }, { status: 400 });
        const clash = await db.collection("users").findOne({ email: email.toLowerCase(), userId: { $ne: id } }, { projection: { _id: 1 } });
        if (clash) return NextResponse.json({ error: "Another login already uses that email." }, { status: 409 });
        patch.email = email.toLowerCase();
      }
      if (phone !== undefined) patch.phone = phone;
    }
    const newRole = str(body.role, 40);
    const curRole = String(kind === "user" ? account.doc.role : account.doc.auth?.role ?? "member");
    if (newRole && newRole !== curRole) {
      if (kind === "user" && (await onlyAdminOfOrg(db, account.doc))) return NextResponse.json({ error: "This is the only administrator for their organisation. Hand over to someone else first." }, { status: 409 });
      if (!assignableRoles(ctx.actor.role, ALL_ROLES).includes(newRole)) return NextResponse.json({ error: "You can only give roles below your own level." }, { status: 403 });
      if (kind === "user") {
        patch.role = newRole;
        // Keep the role list on the login in step with its main role (scope stays the login's own organisation).
        const scopeType = account.doc.clubId ? "club" : account.doc.associationId ? "association" : "global";
        const scopeId = account.doc.clubId ?? account.doc.associationId ?? undefined;
        const kept = (Array.isArray(account.doc.roles) ? account.doc.roles : []).filter((r: { role: string }) => r.role !== curRole);
        patch.roles = [...kept, { role: newRole, scopeType, ...(scopeId ? { scopeId } : {}), grantedAt: new Date().toISOString(), grantedBy: ctx.actor.userId, active: true }];
      } else {
        patch["auth.role"] = newRole;
      }
      roleChange = { from: curRole, to: newRole };
    }
    if (Object.keys(patch).length === 0) return NextResponse.json({ error: "Nothing to change." }, { status: 400 });
  }

  const res = await performAccountAction(db, ctx.actor, kind, id, action, { reason: str(body.reason, 200), patch });
  if (!res.ok) return NextResponse.json({ error: res.error }, { status: res.status });

  if (roleChange) {
    const after = await findAccount(db, kind, id);
    await logAuthEvent(db, "role_change", {
      actor: ctx.actor, target: after ? { ...targetActor(after), roles: after.kind === "user" ? rolesOfUserDoc(after.doc) : undefined } : undefined,
      detail: roleChange,
    });
  }

  // Tell the person when an administrator resets their password (the temporary one is shown to the admin once).
  if (action === "reset-password" && res.tempPassword) {
    const a = await findAccount(db, kind, id);
    const to = a ? targetActor(a).email : undefined;
    if (to) {
      await sendEmail({
        to, subject: "Your password was reset",
        html: `<p>An administrator reset your password. You'll be asked to choose a new one when you next sign in.</p>`,
      }).catch(() => undefined);
    }
  }
  return NextResponse.json({ success: true, state: res.state, tempPassword: res.tempPassword });
}
