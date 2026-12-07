// lib/auth/sessionVersion.ts
// A counter on each login (`sessionVersion` on a staff login, `auth.sessionVersion` on a member login) that is
// copied into the session cookie at sign-in. Raising it signs the login out everywhere at once: a password
// reset or change, a disable or removal, or "sign out everywhere". Cookies carrying an older number stop
// working on their next request.

import type { Db } from "mongodb";
import type { AccountKind } from "@/lib/auth/accountRules";
import { forgetAccountState } from "@/lib/auth/accountGate";

export const sessionVersionField = (kind: AccountKind) => (kind === "user" ? "sessionVersion" : "auth.sessionVersion");

/** The `$inc` to include in an update that must also revoke existing sessions. */
export const bumpOp = (kind: AccountKind) => ({ $inc: { [sessionVersionField(kind)]: 1 } });

export async function bumpSessionVersion(db: Db, kind: AccountKind, filter: Record<string, unknown>): Promise<void> {
  await db.collection(kind === "user" ? "users" : "members").updateOne(filter, bumpOp(kind));
  forgetAccountState();
}

