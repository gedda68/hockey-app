import type { Db } from "mongodb";
import { applySchedule, todayUtc, type Surface } from "@/lib/sponsors/schedule";
import {
  normalizePublicPartners,
  type PublicSitePartner,
} from "@/lib/tenant/tenantPartners";

export { partnerRefFromRow } from "@/lib/sponsors/partnerRef";

export function utcDayString(d = new Date()): string {
  return d.toISOString().slice(0, 10);
}

export async function loadPartnersForPublicScope(
  db: Db,
  scopeType: "association" | "club",
  scopeId: string,
  audience: "public" | "adult" = "public",
  /** Set to apply date-controlled sponsor bookings for that surface (counting and clicks); leave out for reports, which list everyone. */
  surface?: Surface,
): Promise<PublicSitePartner[] | null> {
  const list = await loadPartnersRaw(db, scopeType, scopeId, audience);
  if (!list) return null;
  return surface ? applySchedule(list.partners, list.schedule, surface, todayUtc()) : list.partners;
}

async function loadPartnersRaw(
  db: Db,
  scopeType: "association" | "club",
  scopeId: string,
  audience: "public" | "adult",
): Promise<{ partners: PublicSitePartner[]; schedule: unknown } | null> {
  const sid = scopeId.trim();
  if (!sid) return null;

  if (scopeType === "association") {
    const assoc = await db.collection("associations").findOne(
      { associationId: sid },
      { projection: { branding: 1, partnerSchedule: 1 } },
    );
    if (!assoc) return null;
    const b = (assoc as { branding?: unknown }).branding;
    const br = b && typeof b === "object" && !Array.isArray(b) ? (b as Record<string, unknown>) : {};
    return { partners: normalizePublicPartners(br.partners ?? br.sponsors, audience), schedule: (assoc as { partnerSchedule?: unknown }).partnerSchedule };
  }

  const club = await db.collection("clubs").findOne(
    { $or: [{ id: sid }, { slug: sid }] },
    { projection: { publicPartners: 1, branding: 1, partnerSchedule: 1 } },
  );
  if (!club) return null;
  const cr = club as Record<string, unknown>;
  const clubBranding =
    cr.branding && typeof cr.branding === "object" && !Array.isArray(cr.branding)
      ? (cr.branding as Record<string, unknown>)
      : {};
  return { partners: normalizePublicPartners(cr.publicPartners ?? clubBranding.partners, audience), schedule: cr.partnerSchedule };
}

export const PARTNER_STRIP_CLICK_COLLECTION = "partner_strip_click_daily";
