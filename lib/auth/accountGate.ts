// lib/auth/accountGate.ts
// Checks the stored state of the login behind a session, so that disabling or restricting someone takes
// effect on their next request instead of when their cookie runs out. A short cache keeps a burst of calls
// to a single lookup. A session whose version no longer matches the login's (see sessionVersion.ts) counts
// as signed out.

import { ObjectId, type Db } from "mongodb";
import { normaliseAccountState, sessionRevoked, type AccountState } from "@/lib/auth/accountRules";

const cache = new Map<string, { s: AccountState; at: number }>();
const TTL_MS = 4000;

/** Drop the cached state after an admin changes it, so this server reflects it at once. */
export function forgetAccountState() { cache.clear(); }

export async function accountStateForSession(
  db: Db,
  session: { userId?: string; memberId?: string | null; staffUser?: boolean; role?: string; sessionVersion?: number },
  now = Date.now(),
): Promise<AccountState> {
  const memberId = session.memberId ? String(session.memberId) : "";
  // The cache is per session version, so a person who signs in again after a password change is never judged by the old cookie.
  const key = `${session.staffUser || !memberId ? `u:${session.userId}` : `m:${memberId}`}#${Number(session.sessionVersion) || 0}`;
  const hit = cache.get(key);
  if (hit && now - hit.at < TTL_MS) return hit.s;

  let state: AccountState = "active";
  try {
    if (session.staffUser || !memberId) {
      if (session.userId) {
        const u = await db.collection("users").findOne({ userId: session.userId }, { projection: { status: 1, sessionVersion: 1 } });
        if (u) state = sessionRevoked(session.sessionVersion, u.sessionVersion) ? "disabled" : normaliseAccountState(u.status);
      }
    } else if (ObjectId.isValid(memberId)) {
      const m = await db.collection("members").findOne({ _id: new ObjectId(memberId) }, { projection: { "auth.status": 1, "auth.sessionVersion": 1 } });
      if (m) state = sessionRevoked(session.sessionVersion, m.auth?.sessionVersion) ? "disabled" : normaliseAccountState(m.auth?.status);
    }
  } catch {
    return "active"; // never lock people out because the check failed
  }
  if (cache.size > 5000) cache.clear();
  cache.set(key, { s: state, at: now });
  return state;
}
