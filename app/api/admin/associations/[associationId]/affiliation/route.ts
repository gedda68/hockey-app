// GET/PUT /api/admin/associations/[associationId]/affiliation
// The yearly affiliation fee per member (junior, senior, masters) and the invoices raised from it.

import { dbName } from "@/lib/dbName";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import clientPromise from "@/lib/mongodb";
import { requirePermission, requireResourceAccess } from "@/lib/auth/middleware";
import { INVOICES_COL } from "@/lib/finance/fines";
import { loadFees } from "@/lib/finance/affiliationService";
import { ROLE_KINDS } from "@/lib/finance/affiliation";
import { amountDueCents, DUE_MONTH_DAY } from "@/lib/finance/affiliation";

type Params = { params: Promise<{ associationId: string }> };
const cents = z.number().int().min(0).max(10_000_000);
const Rates = z.object({ juniorCents: cents, seniorCents: cents, mastersCents: cents });
const Roles = z.object({ coachCents: cents, managerCents: cents, physioCents: cents, umpireCents: cents, technicalCents: cents });
const Body = z.object({ enabled: z.boolean(), juniorCents: cents, seniorCents: cents, mastersCents: cents, associationFees: Rates.optional(), roleFees: Roles.optional() });

export async function GET(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("fees", "GET");
  if (areaDenied) return areaDenied;
  const { associationId } = await params;
  const { response } = await requirePermission(request, "association.fees");
  if (response) return response;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;
  const db = (await clientPromise).db(dbName());
  const { enabled, fees, associationFees, roleFees, ownAssociationRates } = await loadFees(db, associationId);
  const today = new Date().toISOString().slice(0, 10);
  const rows = (await db.collection(INVOICES_COL).find({ kind: "affiliation", issuerAssociationId: associationId }, { projection: { _id: 0 } }).sort({ issuedAt: -1 }).limit(500).toArray()) as Record<string, unknown>[];
  const clubs = (await db.collection("clubs").find({ id: { $in: [...new Set(rows.map((r) => String(r.billedClubId)))] } }, { projection: { id: 1, name: 1 } }).toArray()) as unknown as { id: string; name?: string }[];
  const assocs = (await db.collection("associations").find({ associationId: { $in: [...new Set(rows.map((r) => String(r.billedAssociationId ?? "")).filter(Boolean))] } }, { projection: { associationId: 1, name: 1 } }).toArray()) as unknown as { associationId: string; name?: string }[];
  const nameOf = new Map<string, string>([...clubs.map((c) => [c.id, c.name ?? c.id] as [string, string]), ...assocs.map((a) => [a.associationId, a.name ?? a.associationId] as [string, string])]);
  const invoices = rows.map((r) => {
    const owing = r.status === "issued" ? amountDueCents(Number(r.baseCents ?? 0), String(r.dueDate), today) : null;
    return { invoiceId: r.invoiceId, clubId: r.billedClubId ?? r.billedAssociationId, billedType: r.billedAssociationId ? "association" : "club", clubName: nameOf.get(String(r.billedAssociationId ?? r.billedClubId)) ?? (r.billedAssociationId ?? r.billedClubId), year: r.year, dueDate: r.dueDate, description: r.description, counts: r.counts, baseCents: r.baseCents, status: r.status, amountCents: r.status === "paid" ? r.amountCents : owing?.amountCents ?? r.baseCents, surchargePct: r.status === "paid" ? r.surchargePct ?? 0 : owing?.pct ?? 0, paidDate: r.paidDate ?? null };
  });
  return NextResponse.json({ enabled, fees: fees ?? { juniorCents: 0, seniorCents: 0, mastersCents: 0 }, associationFees: associationFees ?? { juniorCents: 0, seniorCents: 0, mastersCents: 0 }, ownAssociationRates, roleFees, roleKinds: ROLE_KINDS, dueMonthDay: DUE_MONTH_DAY, invoices });
}

async function PUT_handler(request: NextRequest, { params }: Params) {
  const areaDenied = await areaGuard("fees", "PUT");
  if (areaDenied) return areaDenied;
  const { associationId } = await params;
  const { response } = await requirePermission(request, "association.fees");
  if (response) return response;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return scope.response;
  const parsed = Body.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Enter the three fees as whole cents of zero or more" }, { status: 400 });
  const db = (await clientPromise).db(dbName());
  const r = await db.collection("associations").updateOne({ associationId }, { $set: { affiliation: parsed.data, updatedAt: new Date() } });
  if (!r.matchedCount) return NextResponse.json({ error: "Association not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}

export const PUT = auditedRoute(PUT_handler);
