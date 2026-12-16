// lib/sponsors/bookings.ts — booked sponsor placements: who is booked, for which dates and where, how many shows were
// agreed, and how many have been delivered. Pure: the API loads the bookings and the daily figures.

import { z } from "zod";
import { partnerRefFromRow } from "@/lib/analytics/partnerStripClick";
import type { DailyRow } from "@/lib/sponsors/report";

export const PLACEMENTS = ["site", "portal", "both"] as const;
export type Placement = (typeof PLACEMENTS)[number];
export const PLACEMENT_LABELS: Record<Placement, string> = { site: "Public website", portal: "Members' portal", both: "Website and portal" };

const day = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a date");

export const BookingInput = z
  .object({
    bookingId: z.string().trim().min(1).max(60).optional(),
    partnerName: z.string().trim().min(1, "Sponsor name needed").max(120),
    partnerUrl: z.string().trim().max(300).optional().or(z.literal("")),
    startDate: day,
    endDate: day,
    placement: z.enum(PLACEMENTS).default("both"),
    agreedImpressions: z.number().int().min(0).max(100_000_000).optional(),
    feeDollars: z.number().min(0).max(10_000_000).optional(),
    contactEmail: z.string().trim().email().max(200).optional().or(z.literal("")),
    notes: z.string().trim().max(500).optional(),
    /** Show this sponsor only while the booking runs (and only in the booked places). */
    controlsDisplay: z.boolean().optional(),
    /** Email the sponsor's contact about renewals; on unless switched off. */
    emailSponsor: z.boolean().optional(),
  })
  .refine((b) => b.endDate >= b.startDate, { message: "The end date can't be before the start date", path: ["endDate"] });
export type BookingInputT = z.infer<typeof BookingInput>;

export interface Booking {
  bookingId: string;
  partnerName: string;
  partnerUrl?: string;
  partnerRef: string;
  startDate: string;
  endDate: string;
  placement: Placement;
  agreedImpressions?: number;
  feeCents?: number;
  contactEmail?: string;
  notes?: string;
  controlsDisplay?: boolean;
  emailSponsor?: boolean;
  cancelled?: boolean;
}

/** The stored shape for a validated booking (the reference is what impressions and clicks are counted under). */
export function toBooking(input: BookingInputT, bookingId: string): Booking {
  const url = input.partnerUrl?.trim() || undefined;
  return {
    bookingId,
    partnerName: input.partnerName,
    ...(url ? { partnerUrl: url } : {}),
    partnerRef: partnerRefFromRow(input.partnerName, url),
    startDate: input.startDate,
    endDate: input.endDate,
    placement: input.placement,
    ...(input.agreedImpressions !== undefined ? { agreedImpressions: input.agreedImpressions } : {}),
    ...(input.feeDollars !== undefined ? { feeCents: Math.round(input.feeDollars * 100) } : {}),
    ...(input.contactEmail?.trim() ? { contactEmail: input.contactEmail.trim() } : {}),
    ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
    controlsDisplay: input.controlsDisplay === true,
    emailSponsor: input.emailSponsor !== false,
  };
}

export type BookingState = "upcoming" | "running" | "ended" | "cancelled";
export type Pace = "no_target" | "not_started" | "met" | "ahead" | "on_track" | "behind";

const ms = (d: string) => Date.parse(`${d}T00:00:00Z`);
const daysBetween = (a: string, b: string) => Math.round((ms(b) - ms(a)) / 86400_000);

export function bookingState(b: Pick<Booking, "startDate" | "endDate" | "cancelled">, today: string): BookingState {
  if (b.cancelled) return "cancelled";
  if (today < b.startDate) return "upcoming";
  if (today > b.endDate) return "ended";
  return "running";
}

export interface Delivery {
  state: BookingState;
  impressions: number;
  clicks: number;
  agreed: number | null;
  /** Share of the agreed shows delivered so far (0 to more than 100), null when no number was agreed. */
  percent: number | null;
  /** Shows that should have happened by today if spread evenly across the booking. */
  expected: number | null;
  pace: Pace;
  daysLeft: number | null;
  totalDays: number;
}

const placementMatches = (p: Placement, source: unknown) => p === "both" || source === p;

/** What a booking has delivered, from the daily figures. Only days inside the booking, and no later than today, count. */
export function deliveryOf(b: Booking, rows: DailyRow[], today: string): Delivery {
  const state = bookingState(b, today);
  const upTo = today < b.endDate ? today : b.endDate;
  let impressions = 0, clicks = 0;
  for (const r of rows) {
    if (r.partnerRef !== b.partnerRef || r.day < b.startDate || r.day > upTo || !placementMatches(b.placement, r.source)) continue;
    impressions += r.impressions ?? 0;
    clicks += r.clicks ?? 0;
  }
  const totalDays = daysBetween(b.startDate, b.endDate) + 1;
  const agreed = b.agreedImpressions && b.agreedImpressions > 0 ? b.agreedImpressions : null;
  const elapsed = state === "upcoming" ? 0 : Math.min(totalDays, daysBetween(b.startDate, today) + 1);
  const expected = agreed ? Math.round((agreed * elapsed) / totalDays) : null;
  let pace: Pace = "no_target";
  if (agreed) {
    if (impressions >= agreed) pace = "met";
    else if (state === "upcoming") pace = "not_started";
    else if (state === "ended") pace = "behind";
    else pace = impressions >= (expected ?? 0) * 1.1 ? "ahead" : impressions >= (expected ?? 0) * 0.9 ? "on_track" : "behind";
  }
  return {
    state, impressions, clicks, agreed,
    percent: agreed ? Math.round((impressions / agreed) * 100) : null,
    expected, pace,
    daysLeft: state === "running" ? daysBetween(today, b.endDate) : null,
    totalDays,
  };
}

export const PACE_LABELS: Record<Pace, string> = {
  no_target: "No target set", not_started: "Not started", met: "Target met", ahead: "Ahead of pace", on_track: "On track", behind: "Behind pace",
};

export interface DeliveryDetail extends Delivery {
  daily: { day: string; impressions: number; clicks: number }[];
  bySource: Record<"site" | "portal", { impressions: number; clicks: number }>;
}

/** The delivery figures plus the day-by-day and where-seen breakdown, for the proof-of-delivery page. Days run from the start to the end, or to today while it is still running. */
export function deliveryDetail(b: Booking, rows: DailyRow[], today: string): DeliveryDetail {
  const base = deliveryOf(b, rows, today);
  const last = today < b.endDate ? today : b.endDate;
  const bySource = { site: { impressions: 0, clicks: 0 }, portal: { impressions: 0, clicks: 0 } };
  const byDay = new Map<string, { impressions: number; clicks: number }>();
  for (const r of rows) {
    if (r.partnerRef !== b.partnerRef || r.day < b.startDate || r.day > last || !placementMatches(b.placement, r.source)) continue;
    const s = r.source === "portal" ? "portal" : "site";
    bySource[s].impressions += r.impressions ?? 0;
    bySource[s].clicks += r.clicks ?? 0;
    const d = byDay.get(r.day) ?? { impressions: 0, clicks: 0 };
    d.impressions += r.impressions ?? 0;
    d.clicks += r.clicks ?? 0;
    byDay.set(r.day, d);
  }
  const daily: DeliveryDetail["daily"] = [];
  if (last >= b.startDate) {
    for (let t = ms(b.startDate); t <= ms(last) && daily.length < 800; t += 86400_000) {
      const day = new Date(t).toISOString().slice(0, 10);
      daily.push({ day, ...(byDay.get(day) ?? { impressions: 0, clicks: 0 }) });
    }
  }
  return { ...base, daily, bySource };
}
