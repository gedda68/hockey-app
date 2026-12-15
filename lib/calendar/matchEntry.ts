// lib/calendar/matchEntry.ts — a calendar entry for one public match ("Add to calendar" on a match card). Pure.

import { buildCalendar, type CalItem, type CalStatus } from "@/lib/calendar/ics";

export type MatchForCalendar = {
  matchId: string;
  homeTeam: string;
  awayTeam: string;
  dateTime: string;
  round?: string | number;
  division?: string;
  status?: string;
  location?: string;
};

const MATCH_MINUTES = 90;

export const matchStatus = (s: unknown): CalStatus =>
  /cancel/i.test(String(s ?? "")) ? "CANCELLED" : /postpone/i.test(String(s ?? "")) ? "TENTATIVE" : "CONFIRMED";

/** null when the match has no usable start time (nothing to put in a calendar). */
export function matchCalendarItem(m: MatchForCalendar, o: { venue?: string | null; url?: string }): CalItem | null {
  const start = new Date(m.dateTime);
  if (Number.isNaN(start.getTime())) return null;
  return {
    uid: `public-match-${m.matchId}`,
    title: `${m.homeTeam || "TBC"} v ${m.awayTeam || "TBC"}`,
    start,
    end: new Date(start.getTime() + MATCH_MINUTES * 60_000),
    location: o.venue || m.location || undefined,
    description: [m.division, m.round ? `Round ${m.round}` : ""].filter(Boolean).join(" · ") || undefined,
    url: o.url,
    status: matchStatus(m.status),
    alarmMinutes: 60,
  };
}

export function matchCalendarFile(m: MatchForCalendar, o: { venue?: string | null; url?: string; now?: Date }): string | null {
  const item = matchCalendarItem(m, o);
  if (!item) return null;
  return buildCalendar({ name: item.title, items: [item], now: o.now ?? new Date() });
}

/** A safe file name from the match id. */
export const matchFileName = (matchId: string) => `${matchId.replace(/[^A-Za-z0-9_-]/g, "-").slice(0, 60) || "match"}.ics`;
