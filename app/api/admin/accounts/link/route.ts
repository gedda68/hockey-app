// POST /api/admin/accounts/link — attach a staff login to the member record of the same person, so one login
// carries both their staff roles and their personal screens. A person decides each link; it is logged.
import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import { getDatabase } from "@/lib/mongodb";
import { canManageAccount, normaliseAccountState } from "@/lib/auth/accountRules";
import { findAccount, personOfActor, personOfMember, requireAccountAdmin, targetActor } from "@/lib/auth/accountServer";
import { logAuthEvent } from "@/lib/auth/authEvents";

export async function POST(request: NextRequest) {
  const db = await getDatabase();
  const ctx = await requireAccountAdmin(db);
  if (ctx instanceof NextResponse) return ctx;
  const body = await request.json().catch(() => ({}));
  const userId = String(body.userId ?? "");
  const memberObjectId = String(body.memberObjectId ?? "");
  if (!userId || !ObjectId.isValid(memberObjectId)) return NextResponse.json({ error: "userId and memberObjectId are required" }, { status: 400 });

  const account = await findAccount(db, "user", userId);
  if (!account) return NextResponse.json({ error: "Login not found" }, { status: 404 });
  const member = await db.collection("members").findOne({ _id: new ObjectId(memberObjectId) });
  if (!member) return NextResponse.json({ error: "Member not found" }, { status: 404 });

  const me = personOfActor(ctx.actor);
  const okUser = canManageAccount(ctx.tree, me, { role: String(account.doc.role ?? ""), clubId: account.doc.clubId, associationId: account.doc.associationId, userId, kind: "user" }, { action: "update" });
  if (!okUser.ok) return NextResponse.json({ error: okUser.reason }, { status: 403 });
  const okMember = canManageAccount(ctx.tree, me, personOfMember(member), { action: "update" });
  if (!okMember.ok && ctx.actor.role !== "super-admin") return NextResponse.json({ error: "That member is outside your organisation." }, { status: 403 });

  const other = await db.collection("users").findOne({ memberId: memberObjectId, userId: { $ne: userId } }, { projection: { username: 1, status: 1 } });
  if (other && normaliseAccountState(other.status) !== "deleted") {
    return NextResponse.json({ error: `This member is already linked to the login "${other.username}". Unlink it first.` }, { status: 409 });
  }
  if (member.auth?.username && normaliseAccountState(member.auth?.status) !== "deleted") {
    return NextResponse.json({ error: `This member already has their own login ("${member.auth.username}"). Disable or delete that one first, so the person has a single login.` }, { status: 409 });
  }

  await db.collection("users").updateOne({ userId }, { $set: { memberId: memberObjectId, updatedAt: new Date(), updatedBy: ctx.actor.userId } });
  await logAuthEvent(db, "account_link", {
    actor: ctx.actor, target: targetActor(account),
    detail: { memberId: member.memberId ?? null, memberObjectId, memberName: `${member.personalInfo?.firstName ?? ""} ${member.personalInfo?.lastName ?? ""}`.trim() },
  });
  return NextResponse.json({ success: true });
}
