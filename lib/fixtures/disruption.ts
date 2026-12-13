// lib/fixtures/disruption.ts — what happened to a match (postponed, cancelled, moved, back on) and what to tell people.
// Pure: no database. The notifying and the weather closure live in disruptionNotify.ts and weatherClosure.ts.

export const REASONS = ["weather", "lightning", "heat", "ground_unfit", "other"] as const;
export type Reason = (typeof REASONS)[number];
export const REASON_LABEL: Record<Reason, string> = { weather: "Wet weather", lightning: "Lightning", heat: "Extreme heat", ground_unfit: "Ground unfit to play", other: "Another reason" };
export const isReason = (v: unknown): v is Reason => (REASONS as readonly string[]).includes(String(v));

export type Kind = "postponed" | "cancelled" | "reinstated" | "rescheduled" | "venue_changed";
export interface Snapshot { status?: string | null; scheduledStart?: string | null; venueName?: string | null }
const OFF = ["postponed", "cancelled"];
const norm = (v: unknown) => String(v ?? "");

/** What changed between two versions of a match worth telling people about. Null when nothing they need to know. */
export function classifyChange(before: Snapshot, after: Snapshot): Kind | null {
  const b = norm(before.status || "scheduled"), a = norm(after.status || "scheduled");
  if (a === "cancelled" && b !== "cancelled") return "cancelled";
  if (a === "postponed" && b !== "postponed") return "postponed";
  if (OFF.includes(b) && a === "scheduled") return "reinstated";
  if (OFF.includes(a)) return null;
  if (a !== "scheduled" && a !== "in_progress") return null;
  if (norm(before.scheduledStart) !== norm(after.scheduledStart)) return "rescheduled";
  if (norm(before.venueName) !== norm(after.venueName)) return "venue_changed";
  return null;
}

export type Audience = "player" | "guardian" | "official" | "follower";
export interface Context { home: string; away: string; competition?: string; round?: number; before?: Snapshot; after?: Snapshot; reason?: Reason; note?: string }
const when = (iso?: string | null) => (iso ? new Date(iso).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Australia/Brisbane" }) : "a time to be confirmed");

/** The notice for one kind of person: players hear "your match", officials "your appointment", followers "a team you follow". */
export function noticeText(kind: Kind, c: Context, audience: Audience, child?: string): { title: string; message: string } {
  const match = `${c.home} v ${c.away}${c.round ? ` (round ${c.round})` : ""}`;
  const whose = audience === "player" ? "Your match" : audience === "guardian" ? `${child ?? "Your child"}'s match` : audience === "official" ? "A match you are appointed to" : "A match for a team you follow";
  const why = c.reason ? ` Reason: ${REASON_LABEL[c.reason].toLowerCase()}.` : "";
  const extra = c.note?.trim() ? ` ${c.note.trim()}` : "";
  const was = when(c.before?.scheduledStart);
  switch (kind) {
    case "postponed": return { title: "Match postponed", message: `${whose} ${match} on ${was} has been postponed.${why}${extra} A new time will be announced.` };
    case "cancelled": return { title: "Match cancelled", message: `${whose} ${match} on ${was} has been cancelled.${why}${extra}` };
    case "reinstated": return { title: "Match back on", message: `${whose} ${match} is back on for ${when(c.after?.scheduledStart)}${c.after?.venueName ? ` at ${c.after.venueName}` : ""}.${extra}` };
    case "rescheduled": return { title: "Match time changed", message: `${whose} ${match} has moved from ${was} to ${when(c.after?.scheduledStart)}${c.after?.venueName ? ` at ${c.after.venueName}` : ""}.${why}${extra}` };
    case "venue_changed": return { title: "Match venue changed", message: `${whose} ${match} on ${when(c.after?.scheduledStart)} is now at ${c.after?.venueName ?? "a venue to be confirmed"} (was ${c.before?.venueName ?? "TBC"}).${extra}` };
  }
}

/** The Brisbane calendar day (YYYY-MM-DD) as a start and end in milliseconds. */
export function brisbaneDay(day: string): { from: number; to: number } | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return null;
  const from = Date.parse(`${day}T00:00:00+10:00`);
  return Number.isFinite(from) ? { from, to: from + 86_400_000 } : null;
}

export interface ClosureFixture { fixtureId: string; status?: string | null; scheduledStart?: string | null; venueName?: string | null; pitchId?: string | null; seasonCompetitionId?: string | null }
/** Which matches a closure covers: on that day, at that ground or pitch (when named), not already played, started or off. */
export function closureTargets(fixtures: ClosureFixture[], f: { day: string; venueName?: string; pitchId?: string; seasonCompetitionId?: string; action: "postponed" | "cancelled" | "reinstate" }): ClosureFixture[] {
  const d = brisbaneDay(f.day);
  if (!d) return [];
  const eligible = (s?: string | null) => (f.action === "reinstate" ? s === "postponed" : !s || s === "scheduled");
  return fixtures.filter((x) => {
    const t = Date.parse(String(x.scheduledStart ?? ""));
    if (!Number.isFinite(t) || t < d.from || t >= d.to) return false;
    if (!eligible(x.status)) return false;
    if (f.venueName && String(x.venueName ?? "").trim().toLowerCase() !== f.venueName.trim().toLowerCase()) return false;
    if (f.pitchId && x.pitchId !== f.pitchId) return false;
    if (f.seasonCompetitionId && x.seasonCompetitionId !== f.seasonCompetitionId) return false;
    return true;
  });
}
