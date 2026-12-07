// lib/auth/twoStepEmail.ts — emailing a sign-in code to a login that uses the "email" second step.
import type { Db, Document } from "mongodb";
import { ObjectId } from "mongodb";
import { sendEmail } from "@/lib/email/client";
import { buildTwoStepCodeEmail } from "@/lib/email/templates/passwordChanged";
import { EMAIL_CODE_MINUTES, newEmailCode, type Challenge } from "@/lib/auth/twoStep";

/** The account document a challenge or a signed-in session points at. */
export async function loadAccountDoc(db: Db, kind: "user" | "member", id: string): Promise<Document | null> {
  const coll = db.collection(kind === "user" ? "users" : "members");
  const filter = ObjectId.isValid(id) && id.length === 24 ? { _id: new ObjectId(id) } : { _id: id as never };
  return coll.findOne(filter as never);
}

export const twoStepPath = (kind: "user" | "member") => (kind === "user" ? "twoStep" : "auth.twoStep");

export const accountEmail = (kind: "user" | "member", doc: Document): { to?: string; first: string } =>
  kind === "user"
    ? { to: doc.email, first: String(doc.firstName ?? "") || "there" }
    : { to: doc.contact?.primaryEmail ?? doc.contact?.email, first: String(doc.personalInfo?.firstName ?? "") || "there" };

/** Stores a fresh code on the login and emails it. Never throws. */
export async function sendTwoStepEmailCode(db: Db, c: Pick<Challenge, "kind" | "id">): Promise<boolean> {
  try {
    const doc = await loadAccountDoc(db, c.kind, c.id);
    if (!doc) return false;
    const { to, first } = accountEmail(c.kind, doc);
    if (!to || /\.invalid$/i.test(to)) return false;
    const { code, stored } = newEmailCode();
    await db.collection(c.kind === "user" ? "users" : "members").updateOne({ _id: doc._id }, { $set: { [`${twoStepPath(c.kind)}.emailCode`]: stored } });
    const mail = buildTwoStepCodeEmail({ firstName: first, code, minutes: EMAIL_CODE_MINUTES });
    await sendEmail({ to, ...mail });
    return true;
  } catch (e) {
    console.error("two-step email failed:", e);
    return false;
  }
}
