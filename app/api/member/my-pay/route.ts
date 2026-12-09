// GET /api/member/my-pay
// Everything this person is paid for, across every association and club: each service with where it is up to
// (allocated → accepted → completed → approved → paid), what it pays for the level of match, and what's still owed.

import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { priceUmpireForMatch } from "@/lib/officiating/umpireMatchPayment";
import { groupOf } from "@/lib/officiating/suitability";
import { chooseTier, credentialTiers } from "@/lib/officiating/payTier";
import { stageOf, totalsByOrg, totalsOf, type PayItem } from "@/lib/officiating/payLifecycle";
import { maskedPayout, type PayoutDetails } from "@/lib/payments/payee";

type Doc = Record<string, unknown>;

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const base = [session.memberId, session.userId].filter((v): v is string => !!v);
  if (!base.length) return NextResponse.json({ items: [], totals: totalsOf([]), byOrg: [], payout: null });

  const db = (await clientPromise).db();
  const reg = (await db.collection("association_official_register").find({ memberId: { $in: base }, isActive: { $ne: false } }, { projection: { memberId: 1, umpireNumber: 1 } }).toArray()) as Doc[];
  const ids = [...new Set([...base, ...reg.flatMap((r) => [String(r.memberId ?? ""), String(r.umpireNumber ?? "")]).filter(Boolean)])];

  const [fixtures, lines] = await Promise.all([
    db.collection("league_fixtures").find({ umpires: { $elemMatch: { umpireId: { $in: ids } } } }, { projection: { fixtureId: 1, owningAssociationId: 1, round: 1, scheduledStart: 1, venueName: 1, matchLevel: 1, status: 1, umpires: 1 } }).sort({ scheduledStart: -1 }).limit(300).toArray() as Promise<Doc[]>,
    db.collection("umpire_match_payment_lines").find({ $or: [{ payeePersonId: { $in: ids } }, { umpireId: { $in: ids } }] }, { projection: { _id: 0 } }).limit(1000).toArray() as Promise<Doc[]>,
  ]);

  const services = (await db.collection("payee_service_lines").find({ payeePersonId: { $in: ids } }, { projection: { _id: 0 } }).sort({ serviceDate: -1 }).limit(500).toArray()) as Doc[];
  const assocIds = [...new Set([...services.filter((x) => x.scopeType === "association").map((x) => String(x.scopeId)), ...fixtures.map((f) => String(f.owningAssociationId ?? "")), ...lines.map((l) => String(l.associationId ?? ""))].filter(Boolean))];
  const [assocs, schedules, profile] = await Promise.all([
    db.collection("associations").find({ associationId: { $in: assocIds } }, { projection: { associationId: 1, name: 1, code: 1 } }).toArray() as Promise<Doc[]>,
    db.collection("association_umpire_payment_schedules").find({ associationId: { $in: assocIds } }).toArray() as Promise<Doc[]>,
    db.collection("payee_profiles").findOne({ personId: session.memberId || session.userId }) as Promise<Doc | null>,
  ]);
  const nameOf = new Map(assocs.map((a) => [String(a.associationId), String(a.name ?? a.code ?? a.associationId)]));
  const schedOf = new Map(schedules.map((s) => [String(s.associationId), s]));
  const cardTiers = (assoc: string) => [...new Set((((schedOf.get(assoc)?.rates as { qualificationTier: string }[]) ?? [])).map((r) => r.qualificationTier))];
  const tierCache = new Map<string, string | null>();
  const earnedTier = async (assoc: string, uid: string) => { const k = `${assoc}|${uid}`; if (!tierCache.has(k)) tierCache.set(k, (await credentialTiers(db, assoc, [uid], cardTiers(assoc))).get(uid) ?? null); return tierCache.get(k) ?? null; };
  const lineOf = new Map(lines.map((l) => [`${l.fixtureId}|${l.umpireId}`, l]));

  const items: PayItem[] = [];
  const seen = new Set<string>();
  for (const f of fixtures) {
    const assoc = String(f.owningAssociationId ?? "");
    const slots = Array.isArray(f.umpires) ? (f.umpires as Doc[]) : [];
    for (const s of slots) {
      const uid = String(s.umpireId ?? "");
      if (!ids.includes(uid) || s.isStandby === true) continue;
      const line = lineOf.get(`${f.fixtureId}|${uid}`);
      const level = String(f.matchLevel ?? "").trim() || "league";
      const sch = schedOf.get(assoc);
      let amountCents: number | null = line ? (line.amountCents as number | null) : null, estimated = false;
      if (!line && sch) {
        const p = priceUmpireForMatch({ rates: (sch.rates as never[]) ?? [], qualificationTier: chooseTier({ slotTier: (s.qualificationTier as string) ?? null, credentialTier: await earnedTier(assoc, uid), defaultTier: "community" }).tier, matchLevel: level, loadings: { finalsLoadingPercent: Number(sch.finalsLoadingPercent ?? 0) } });
        if (p) { amountCents = p.amountCents; estimated = true; }
      }
      const key = `${f.fixtureId}|${uid}`;
      seen.add(key);
      items.push({ key, fixtureId: String(f.fixtureId), associationId: assoc, associationName: nameOf.get(assoc), description: `${f.round ? `Round ${f.round}` : "Match"}${f.venueName ? ` at ${f.venueName}` : ""}`, role: String(s.umpireType ?? "umpire"), matchLevel: level, scheduledStart: (f.scheduledStart as string) ?? null, attended: s.attendance === "attended", kind: groupOf(String(s.umpireType ?? "")) === "technical" ? "technical" : "umpire", stage: stageOf({ allocationStatus: s.allocationStatus as string, fixtureStatus: f.status as string, lineStatus: line?.status as string, attendance: s.attendance as string }), amountCents, estimated, paidAt: (line?.paidAt as string) ?? null });
    }
  }
  // Pay lines whose fixture is no longer listed (older seasons) still count.
  for (const l of lines) {
    const key = `${l.fixtureId}|${l.umpireId}`;
    if (seen.has(key)) continue;
    const assoc = String(l.associationId ?? "");
    items.push({ key, fixtureId: String(l.fixtureId), associationId: assoc, associationName: nameOf.get(assoc), description: `Match ${l.fixtureId}`, role: String(l.umpireType ?? "umpire"), matchLevel: String(l.matchLevel ?? ""), scheduledStart: null, stage: stageOf({ lineStatus: l.status as string, fixtureStatus: "completed", allocationStatus: "accepted" }), amountCents: (l.amountCents as number | null) ?? null, estimated: false, paidAt: (l.paidAt as string) ?? null });
  }
  // Paid work that isn't a match (coaching, a tournament shift...), from an association or a club.
  const clubIds = [...new Set(services.filter((x) => x.scopeType === "club").map((x) => String(x.scopeId)))];
  const clubs = clubIds.length ? ((await db.collection("clubs").find({ $or: [{ id: { $in: clubIds } }, { clubId: { $in: clubIds } }] }, { projection: { id: 1, clubId: 1, name: 1 } }).toArray()) as Doc[]) : [];
  const clubName = new Map(clubs.flatMap((c) => [[String(c.id ?? ""), String(c.name ?? "")], [String(c.clubId ?? ""), String(c.name ?? "")]] as [string, string][]));
  for (const x of services) {
    if (x.status === "cancelled") continue;
    const sid = String(x.scopeId);
    items.push({ key: `svc|${x.serviceLineId}`, fixtureId: String(x.serviceLineId), associationId: sid, associationName: (x.scopeType === "club" ? clubName.get(sid) : nameOf.get(sid)) || sid, description: String(x.description ?? "Paid service"), role: String(x.kind ?? "service"), scheduledStart: String(x.serviceDate ?? ""), kind: "service", stage: x.status === "paid" ? "paid" : x.status === "approved" ? "approved" : Date.parse(String(x.serviceDate)) > Date.now() ? "accepted" : "completed", amountCents: Number(x.amountCents ?? 0), estimated: false, paidAt: (x.paidAt as string) ?? null });
  }
  items.sort((a, b) => String(b.scheduledStart ?? "").localeCompare(String(a.scheduledStart ?? "")));
  const payout = (profile?.payout as PayoutDetails | undefined) ?? null;
  return NextResponse.json({ items, totals: totalsOf(items), byOrg: totalsByOrg(items), payout: payout ? { method: payout.method, masked: maskedPayout(payout) } : null });
}
