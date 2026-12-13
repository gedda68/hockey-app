// lib/members/officiatingStats.ts — a person's umpiring and technical-official record: this season and all time, what is ahead, and what
// is waiting for a reply. Pure.
import { dutyOutcome, type UmpireAssignmentRow } from "@/lib/member/umpireSelfService";

export interface TechRow { status?: string; dateAllocated?: string; roleLabel?: string }
export interface Tally { umpired: number; technical: number; noShows: number }
export interface OfficiatingView {
  season: Tally; allTime: Tally;
  upcoming: number; awaitingReply: number; technicalAwaitingReply: number;
  /** Most-done technical roles, all time. */
  roles: { label: string; count: number }[];
  hasAny: boolean;
}

const yearOf = (iso: string | null | undefined): number | null => {
  const t = iso ? Date.parse(iso) : NaN;
  return Number.isFinite(t) ? new Date(t + 10 * 3600_000).getUTCFullYear() : null;
};

export function officiatingStats(duties: UmpireAssignmentRow[], tech: TechRow[], now: Date = new Date()): OfficiatingView {
  const year = new Date(now.getTime() + 10 * 3600_000).getUTCFullYear();
  const season: Tally = { umpired: 0, technical: 0, noShows: 0 }, allTime: Tally = { umpired: 0, technical: 0, noShows: 0 };
  let upcoming = 0, awaitingReply = 0;
  for (const d of duties) {
    if (d.isStandby && d.attendance !== "attended") continue;
    const o = dutyOutcome(d, now);
    if (o === "upcoming") { upcoming++; if (d.allocationStatus === "offered") awaitingReply++; continue; }
    const y = yearOf(d.scheduledStart);
    if (o === "completed") { allTime.umpired++; if (y === year) season.umpired++; }
    if (o === "no_show") { allTime.noShows++; if (y === year) season.noShows++; }
  }
  const roles = new Map<string, number>();
  let technicalAwaitingReply = 0;
  for (const t of tech) {
    if (t.status === "declined") continue;
    if (t.status === "assigned" || t.status === "offered" || t.status === "pending") { technicalAwaitingReply++; continue; }
    allTime.technical++;
    if (yearOf(t.dateAllocated) === year) season.technical++;
    const l = t.roleLabel || "Technical official";
    roles.set(l, (roles.get(l) ?? 0) + 1);
  }
  return {
    season, allTime, upcoming, awaitingReply, technicalAwaitingReply,
    roles: [...roles].map(([label, count]) => ({ label, count })).sort((a, b) => b.count - a.count || a.label.localeCompare(b.label)).slice(0, 4),
    hasAny: duties.length + tech.length > 0,
  };
}
