// lib/sponsors/schedule.ts — bookings that switch a sponsor on and off by date. Pure.
//
// A booking set to "show only during these dates" is copied (by the bookings screen, whenever bookings change) onto the club
// or association as `partnerSchedule`. Every place that builds a sponsor list then runs it through applySchedule, so what is shown
// and what is counted stay in step. A sponsor with no such booking is shown as before, so nothing changes until someone ticks it.

import { partnerRefFromRow } from "@/lib/sponsors/partnerRef";

export type Surface = "site" | "portal";
export interface ScheduleEntry { partnerRef: string; startDate: string; endDate: string; placement: "site" | "portal" | "both" }

/** The entries to keep on the club or association: live bookings that control display. */
export function scheduleFrom(bookings: { partnerRef: string; startDate: string; endDate: string; placement: ScheduleEntry["placement"]; cancelled?: boolean; controlsDisplay?: boolean }[]): ScheduleEntry[] {
  return bookings
    .filter((b) => !b.cancelled && b.controlsDisplay === true)
    .map((b) => ({ partnerRef: b.partnerRef, startDate: b.startDate, endDate: b.endDate, placement: b.placement }));
}

/** Reads the stored field defensively: anything that isn't a well-formed entry is ignored. */
export function readSchedule(raw: unknown): ScheduleEntry[] {
  if (!Array.isArray(raw)) return [];
  const out: ScheduleEntry[] = [];
  for (const e of raw) {
    const o = (e ?? {}) as Record<string, unknown>;
    if (typeof o.partnerRef === "string" && typeof o.startDate === "string" && typeof o.endDate === "string" && (o.placement === "site" || o.placement === "portal" || o.placement === "both")) {
      out.push({ partnerRef: o.partnerRef, startDate: o.startDate, endDate: o.endDate, placement: o.placement });
    }
  }
  return out;
}

/** Sponsors with a date-controlled booking show only while one covers today on this surface; every other sponsor is untouched. */
export function applySchedule<T extends { name: string; url?: string }>(partners: T[], schedule: unknown, surface: Surface, today: string): T[] {
  const entries = readSchedule(schedule);
  if (!entries.length) return partners;
  const byRef = new Map<string, ScheduleEntry[]>();
  for (const e of entries) byRef.set(e.partnerRef, [...(byRef.get(e.partnerRef) ?? []), e]);
  return partners.filter((p) => {
    const mine = byRef.get(partnerRefFromRow(p.name, p.url));
    if (!mine) return true;
    return mine.some((e) => e.startDate <= today && today <= e.endDate && (e.placement === "both" || e.placement === surface));
  });
}

export const todayUtc = () => new Date().toISOString().slice(0, 10);
