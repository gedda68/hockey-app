// lib/auth/signInHistory.ts
// Remembers which devices and countries a login has been used from, and shows the person when they last signed in.

import type { Db, Document } from "mongodb";
import { assessSignIn, describeDevice, placeLabel, type KnownDevice, type SignInAssessment } from "@/lib/auth/devices";
import type { AccountKind } from "@/lib/auth/accountRules";
import { sendEmail } from "@/lib/email/client";
import { buildNewSignInEmail } from "@/lib/email/templates/passwordChanged";

export interface SignInResult extends SignInAssessment { place: string }

const asKnown = (raw: unknown): KnownDevice[] =>
  (Array.isArray(raw) ? raw : []).map((k: Document) => ({ id: String(k.id), label: String(k.label ?? ""), country: k.country ? String(k.country) : undefined, firstSeen: new Date(k.firstSeen), lastSeen: new Date(k.lastSeen) }));

/** Compares this sign-in with what the login has used before, and records it. */
export async function recordSignIn(
  db: Db,
  a: { kind: AccountKind; filter: Document; knownRaw: unknown; accountKey: string },
  meta: { userAgent?: string; country?: string; city?: string },
  now = new Date(),
): Promise<SignInResult> {
  const r = assessSignIn(asKnown(a.knownRaw), now, { accountKey: a.accountKey, userAgent: meta.userAgent, country: meta.country });
  try {
    await db.collection(a.kind === "user" ? "users" : "members").updateOne(a.filter, { $set: { [a.kind === "user" ? "knownDevices" : "auth.knownDevices"]: r.updated } });
  } catch (e) {
    console.error("known devices update failed:", e);
  }
  return { ...r, place: placeLabel(meta.city, meta.country) };
}

/** Email the person about a sign-in from a new device or country (never blocks the sign-in). */
export async function notifyNewSignIn(to: string | undefined, firstName: string, r: SignInResult, when = new Date()): Promise<void> {
  if (!to || /\.invalid$/i.test(to)) return;
  const mail = buildNewSignInEmail({ firstName: firstName || "there", device: r.label, place: r.place, newCountry: r.newCountry, when });
  await sendEmail({ to, ...mail }).catch((e) => console.error("new sign-in email failed:", e));
}

export interface SignInNotice {
  previous: { at: string; device: string; place: string } | null;
  warning: { device: string; place: string; newDevice: boolean; newCountry: boolean } | null;
}

/** The previous sign-in (the one before the current), and a warning when the current one was somewhere new. */
export async function signInNoticeFor(db: Db, userId: string): Promise<SignInNotice> {
  const events = await db.collection("auth_events").find({ type: "login", "actor.userId": userId }).sort({ at: -1 }).limit(2).toArray();
  const [current, prev] = events;
  const dev = (e: Document) => String(e?.detail?.device ?? describeDevice(e?.userAgent).label);
  const place = (e: Document) => String(e?.detail?.place ?? placeLabel(e?.city, e?.country));
  return {
    previous: prev ? { at: new Date(prev.at).toISOString(), device: dev(prev), place: place(prev) } : null,
    warning: current?.detail?.newDevice || current?.detail?.newCountry
      ? { device: dev(current), place: place(current), newDevice: !!current.detail.newDevice, newCountry: !!current.detail.newCountry }
      : null,
  };
}
