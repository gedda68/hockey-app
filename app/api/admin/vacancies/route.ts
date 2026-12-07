/**
 * GET  /api/admin/vacancies    open and recent vacancies for this club or association
 * POST /api/admin/vacancies    { memberId, roleKey, reasonCode, note?, vacatedOn, disciplinary?: {...register fields} }
 * Records a vacancy with a date and reason code, ends the person's role, closes their term in the position history, and
 * leaves the position open to be filled at a special meeting. A disciplinary vacancy also writes the Disciplinary
 * Register record (President, Secretary or Member Protection Officer only); the public reason never mentions why.
 */
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { after, NextRequest, NextResponse } from "next/server";
import { alertCommittee, type VacancyLike } from "@/lib/meetings/vacancyAlert";
import { managerContext, newId, POSITION_TERMS, VACANCIES, nameOf, type Holding } from "@/lib/meetings/server";
import { POSITION_CATEGORIES, VACANCY_REASONS, type VacancyReason } from "@/lib/meetings/meetings";
import { getOrgRole } from "@/lib/access/matrix";
import { registerContext, cleanRecord, createDisciplinaryRecord } from "@/lib/meetings/register";

export async function GET() {
  try {
    const c = await managerContext();
    if ("error" in c) return c.error;
    const rows = await c.db.collection(VACANCIES).find({ orgType: c.org.orgType, orgId: c.org.orgId }, { projection: { _id: 0 } }).sort({ vacatedOn: -1 }).limit(200).toArray();
    return NextResponse.json({ vacancies: rows, reasons: Object.fromEntries(Object.entries(VACANCY_REASONS).map(([k, v]) => [k, v.label])) });
  } catch (e) {
    console.error("vacancies list error:", e);
    return NextResponse.json({ error: "Failed to load vacancies" }, { status: 500 });
  }
}

async function POST_handler(request: NextRequest) {
  const areaDenied = await areaGuard("volunteers", "POST");
  if (areaDenied) return areaDenied;

  try {
    const c = await managerContext();
    if ("error" in c) return c.error;
    const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const memberId = String(b.memberId ?? ""), roleKey = String(b.roleKey ?? ""), code = String(b.reasonCode ?? "") as VacancyReason;
    const note = String(b.note ?? "").trim().slice(0, 300);
    const vacatedOn = typeof b.vacatedOn === "string" && /^\d{4}-\d{2}-\d{2}/.test(b.vacatedOn) ? b.vacatedOn.slice(0, 10) : "";
    if (!memberId || !roleKey) return NextResponse.json({ error: "Choose the position holder" }, { status: 400 });
    if (!VACANCY_REASONS[code]) return NextResponse.json({ error: "Choose a reason" }, { status: 400 });
    if (!vacatedOn) return NextResponse.json({ error: "Enter the date the position was vacated" }, { status: 400 });
    if (code === "OTHER" && !note) return NextResponse.json({ error: "A short note is required for Other" }, { status: 400 });
    const role = getOrgRole(c.org.orgType, c.org.orgId, roleKey);
    if (!role || !POSITION_CATEGORIES.has(role.category)) return NextResponse.json({ error: "That isn't a committee or administration position" }, { status: 400 });

    const member = await c.db.collection("members").findOne({ memberId }, { projection: { memberId: 1, personalInfo: 1, roleHoldings: 1 } });
    const holding = ((member?.roleHoldings as (Holding & { orgType?: string })[] | undefined) ?? []).find((h) => h.roleKey === roleKey && h.orgId === c.org.orgId && h.status !== "ended");
    if (!holding) return NextResponse.json({ error: "They don't currently hold this position here" }, { status: 404 });

    let recordId: string | null = null;
    if (code === "DISCIPLINARY") {
      // Only the people who may see the register may record a finding in it.
      const r = await registerContext();
      if ("error" in r) return r.error;
      const v = cleanRecord({ ...(b.disciplinary as Record<string, unknown> | undefined), memberId, roleKey });
      if (!v.ok) return NextResponse.json({ error: v.error }, { status: 400 });
      recordId = await createDisciplinaryRecord(c.db, c.org, v.value, c.me);
    }

    const now = new Date().toISOString();
    const endsAt = new Date(vacatedOn + "T00:00:00.000Z").toISOString();
    await c.db.collection("members").updateOne(
      { memberId, roleHoldings: { $elemMatch: { roleKey, orgId: c.org.orgId, status: { $ne: "ended" } } } },
      { $set: { "roleHoldings.$.status": "ended", "roleHoldings.$.endedAt": endsAt, "roleHoldings.$.endedBy": c.me, updatedAt: now }, $inc: { roleVersion: 1 } },
    );
    const term = await c.db.collection(POSITION_TERMS).findOne({ orgId: c.org.orgId, roleKey, memberId, endDate: null });
    await c.db.collection(POSITION_TERMS).updateMany({ orgId: c.org.orgId, roleKey, memberId, endDate: null }, { $set: { endDate: endsAt, endReason: code, endReasonNote: code === "DISCIPLINARY" ? "" : note, disciplinaryRecordId: recordId } });
    // A mid-term vacancy is filled for the rest of that term only; an annual one for a fresh year.
    const remainderEnds = (term?.scheduledEndDate ?? holding.expiresAt ?? null) ? String(term?.scheduledEndDate ?? holding.expiresAt).slice(0, 10) : null;
    const reason = VACANCY_REASONS[code];
    const doc = {
      vacancyId: newId("VAC"), orgType: c.org.orgType, orgId: c.org.orgId, roleKey, title: role.name, formerHolderId: memberId, formerHolderName: nameOf(member),
      reasonCode: code, note: code === "DISCIPLINARY" ? "" : note, publicMinutes: `${role.name}: ${reason.minutes}`, futureEligibility: reason.future,
      vacatedOn, remainderEnds, status: "open", handoverBy: new Date(new Date(vacatedOn).getTime() + 14 * 86_400_000).toISOString().slice(0, 10),
      recordedBy: c.me, recordedAt: now,
    };
    await c.db.collection(VACANCIES).insertOne({ ...doc, ...(recordId ? { disciplinaryRecordId: recordId } : {}) });
    await c.db.collection("role_holding_log").insertOne({ memberId, roleKey, orgType: c.org.orgType, orgId: c.org.orgId, action: "end", before: holding, after: { status: "ended", reasonCode: code }, by: c.me, byName: c.session.name, at: now }).catch(() => undefined);
    // Tell the committee (email now; in-app, SMS, WhatsApp and push through their settings). Public wording only.
    after(() => alertCommittee(c.db, { ...doc, orgType: c.org.orgType } as VacancyLike, request.nextUrl.origin, [memberId]));
    // The disciplinary record id and the member's reason stay out of the response: only the public text comes back.
    return NextResponse.json({ vacancy: doc }, { status: 201 });
  } catch (e) {
    console.error("vacancy create error:", e);
    return NextResponse.json({ error: "Failed to record the vacancy" }, { status: 500 });
  }
}
export const POST = auditedRoute(POST_handler);
