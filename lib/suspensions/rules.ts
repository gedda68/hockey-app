// lib/suspensions/rules.ts
// Suspensions and tribunal outcomes. A suspension has dates, the activities it covers (playing, officiating,
// coaching), a written reason and an optional tribunal reference. It blocks nomination, selection, roster and
// umpire appointments while it is in force. Pure: no database.

export const ACTIVITIES = ["playing", "officiating", "coaching"] as const;
export type Activity = (typeof ACTIVITIES)[number];

export const MIN_REASON = 10;
export const IMPOSER_ROLES = ["super-admin", "association-admin"] as const;

export interface SuspensionLike {
  status: "active" | "lifted";
  from: string;
  to?: string | null;
  appliesTo: Activity[];
}

export interface ImposeInput { memberId?: string; appliesTo?: string[]; from?: string; to?: string; reason?: string }

export function validateImpose(i: ImposeInput): string[] {
  const p: string[] = [];
  if (!i.memberId) p.push("Choose the member");
  const acts = (i.appliesTo ?? []).filter((a): a is Activity => (ACTIVITIES as readonly string[]).includes(a));
  if (!acts.length) p.push("Choose what the suspension covers: playing, officiating or coaching");
  const f = i.from ? Date.parse(i.from) : NaN;
  if (!Number.isFinite(f)) p.push("Give the date it starts");
  if (i.to) {
    const t = Date.parse(i.to);
    if (!Number.isFinite(t)) p.push("The end date isn't a date");
    else if (Number.isFinite(f) && t < f) p.push("The end date is before the start date");
  }
  if ((i.reason ?? "").trim().length < MIN_REASON) p.push("Record the reason for the decision");
  return p;
}

/** In force on this day: not lifted, started, and not ended (no end date = until lifted). End date is inclusive. */
export function inForce(s: SuspensionLike, at: Date): boolean {
  if (s.status !== "active") return false;
  const day = at.toISOString().slice(0, 10);
  if (s.from.slice(0, 10) > day) return false;
  return !s.to || s.to.slice(0, 10) >= day;
}

export const covers = (s: SuspensionLike, activity: Activity) => s.appliesTo.includes(activity);

export function activeFor<T extends SuspensionLike>(list: T[], activity: Activity, at: Date): T[] {
  return list.filter((s) => inForce(s, at) && covers(s, activity));
}

export function describe(s: SuspensionLike): string {
  const end = s.to ? `until ${s.to.slice(0, 10)}` : "until lifted";
  return `Suspended from ${s.appliesTo.join(", ")} ${end}`;
}

export type Action = "lift" | "amend";

/** Lifting or changing needs a written reason, and can't be done by the member it concerns. */
export function transition(status: SuspensionLike["status"], action: Action, o: { isSubject: boolean; reason?: string; to?: string; from?: string }): { ok: true } | { ok: false; error: string } {
  if (o.isSubject) return { ok: false, error: "You can't change your own suspension" };
  if (status !== "active") return { ok: false, error: "This suspension has already been lifted" };
  if ((o.reason ?? "").trim().length < MIN_REASON) return { ok: false, error: "Record the reason for the decision" };
  if (action === "amend") {
    const t = o.to ? Date.parse(o.to) : NaN;
    if (o.to && !Number.isFinite(t)) return { ok: false, error: "The end date isn't a date" };
    if (o.to && o.from && Number.isFinite(t) && t < Date.parse(o.from)) return { ok: false, error: "The end date is before the start date" };
  }
  return { ok: true };
}
