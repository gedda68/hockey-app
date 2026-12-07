// POST /api/admin/accounts/invite — give a member their login on first need (registration, a payment, an
// invite). One login per member; a junior under the login age has none: a guardian's login acts for them.
import { NextRequest, NextResponse } from "next/server";
import { ObjectId } from "mongodb";
import bcrypt from "bcryptjs";
import { getDatabase } from "@/lib/mongodb";
import { ageOn, canManageAccount, normaliseAccountState } from "@/lib/auth/accountRules";
import { getAuthSettings } from "@/lib/auth/authSettings";
import { newTempPassword, personOfActor, personOfMember, requireAccountAdmin, targetActor } from "@/lib/auth/accountServer";
import { generateUsername } from "@/lib/auth/username";
import { logAuthEvent } from "@/lib/auth/authEvents";
import { sendEmail } from "@/lib/email/client";

export async function POST(request: NextRequest) {
  const db = await getDatabase();
  const ctx = await requireAccountAdmin(db);
  if (ctx instanceof NextResponse) return ctx;
  const body = await request.json().catch(() => ({}));
  const memberObjectId = String(body.memberObjectId ?? "");
  if (!ObjectId.isValid(memberObjectId)) return NextResponse.json({ error: "memberObjectId is required" }, { status: 400 });

  const member = await db.collection("members").findOne({ _id: new ObjectId(memberObjectId) });
  if (!member) return NextResponse.json({ error: "Member not found" }, { status: 404 });
  const ok = canManageAccount(ctx.tree, personOfActor(ctx.actor), personOfMember(member), { action: "update" });
  if (!ok.ok && ctx.actor.role !== "super-admin") return NextResponse.json({ error: "That member is outside your organisation." }, { status: 403 });

  if (member.auth?.username && normaliseAccountState(member.auth?.status) !== "deleted") {
    return NextResponse.json({ error: "This member already has a login." }, { status: 409 });
  }
  const linked = await db.collection("users").findOne({ memberId: memberObjectId }, { projection: { username: 1, status: 1 } });
  if (linked && normaliseAccountState(linked.status) !== "deleted") {
    return NextResponse.json({ error: `This member already signs in with the staff login "${linked.username}".` }, { status: 409 });
  }

  const settings = await getAuthSettings(db);
  const age = ageOn(member.personalInfo?.dateOfBirth);
  if (age !== null && age < settings.juniorLoginAge) {
    return NextResponse.json({ error: `Members under ${settings.juniorLoginAge} don't get their own login. Invite a parent or guardian instead; their login acts for the child.` }, { status: 422 });
  }

  const first = member.personalInfo?.firstName || "member";
  const last = member.personalInfo?.lastName || "unknown";
  const username = await generateUsername(first, last, db);
  const tempPassword = newTempPassword();
  await db.collection("members").updateOne(
    { _id: member._id },
    { $set: { auth: { username, passwordHash: await bcrypt.hash(tempPassword, 12), role: "member", forcePasswordChange: true, status: "active", createdAt: new Date().toISOString(), createdBy: ctx.actor.userId, lastLogin: null } } },
  );
  const created = { ...member, auth: { username, role: "member" } };
  await logAuthEvent(db, "account_invite", { actor: ctx.actor, target: { ...targetActor({ kind: "member", doc: created }), kind: "member" }, detail: { via: String(body.via ?? "admin") } });

  const email = member.contact?.primaryEmail ?? member.contact?.email;
  let emailed = false;
  if (email) {
    emailed = await sendEmail({
      to: email, subject: "Your login",
      html: `<p>Hi ${first},</p><p>A login has been created for you. Your username is <strong>${username}</strong>. Your club will give you a temporary password; you'll choose your own when you first sign in.</p>`,
    }).then(() => true).catch(() => false);
  }
  return NextResponse.json({ success: true, username, tempPassword, emailed });
}
