// /api/admin/integrity-cases/[caseId]
//   GET   the case, as much of it as your role on it allows
//   POST  { action, ... } moves the case on. Each action says who may do it:
//     manager:      triage, flag, resolve_flag, notify_respondent, assign_investigator, convene_panel, escalate, close, note
//     investigator: submit_findings, note
//     panel chair:  propose_decision      another panel member: confirm_decision (four-eyes; creates any suspension)
// Everything is on the case's own timeline; the caller never needs to be an administrator beyond holding the role on this case.
import { areaGuard } from "@/lib/access/enforce";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { resolveSessionMemberId } from "@/lib/auth/sessionMember";
import { notifyMember } from "@/lib/exemptions/notify";
import {
  MIN_TEXT, NEXT_LEVEL, TRIAGE_NEXT, canClose, canConfirmDecision, canOpen, rolesFor, validateDecision, validateFlagResolution,
  validateInvestigator, validatePanel, validateTriage, view, type Case, type Flag, type Sanction,
} from "@/lib/integrity/rules";
import { CASES, strip } from "@/lib/integrity/server";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Ctx = { params: Promise<{ caseId: string }> };

async function load(caseId: string) {
  const session = await getSession();
  if (!session) return { error: NextResponse.json({ error: "Authentication required" }, { status: 401 }) } as const;
  const db = (await clientPromise).db(dbName());
  const raw = (await db.collection(CASES).findOne({ caseId })) as (Case & { accessKeyHash?: string; _id?: unknown }) | null;
  const me = await resolveSessionMemberId(db, session);
  if (!raw) return { error: NextResponse.json({ error: "Case not found" }, { status: 404 }) } as const;
  const actor = { userId: session.userId, memberId: me, role: session.role, clubId: session.clubId, associationId: session.associationId };
  const roles = rolesFor(raw, actor);
  if (!canOpen(roles)) return { error: NextResponse.json({ error: "Case not found" }, { status: 404 }) } as const; // don't confirm it exists
  const { accessKeyHash, ...c } = strip(raw); void accessKeyHash;
  return { db, session, me, ids: [session.userId, me].filter(Boolean) as string[], roles, c: c as Case } as const;
}

export async function GET(_req: NextRequest, { params }: Ctx) {
  const r = await load((await params).caseId);
  if ("error" in r) return r.error;
  return NextResponse.json({ case: view(r.c, r.roles) });
}

async function POST_handler(request: NextRequest, { params }: Ctx) {
  const areaDenied = await areaGuard("incidents", "POST");
  if (areaDenied) return areaDenied;

  const r = await load((await params).caseId);
  if ("error" in r) return r.error;
  const { db, session, ids, roles, c } = r;
  const b = (await request.json().catch(() => ({}))) as Doc;
  const now = new Date().toISOString();
  const by = session.userId;
  const set: Doc = { updatedAt: now };
  const log = (kind: string, note?: string) => ({ at: now, by, kind, ...(note ? { note: String(note).slice(0, 1000) } : {}) });
  const fail = (m: string, s = 400) => NextResponse.json({ error: m }, { status: s });
  const need = (role: string) => roles.includes(role as never);
  const managerIds = ids;
  const timeline: Doc[] = [];
  const notes: { to?: string | null; title: string; message: string }[] = [];

  switch (b.action) {
    case "note": {
      if (!(need("manager") || need("investigator") || need("panel"))) return fail("Forbidden", 403);
      if (String(b.note ?? "").trim().length < 3) return fail("Write the note");
      timeline.push(log("note", b.note)); break;
    }
    case "triage": {
      if (!need("manager")) return fail("Forbidden", 403);
      if (c.status !== "lodged") return fail("This case has already been triaged");
      const bad = validateTriage(b); if (bad) return fail(bad);
      const next = TRIAGE_NEXT[b.outcome as keyof typeof TRIAGE_NEXT];
      if (next === "closed") { const why = canClose(c); if (why) return fail(why); }
      Object.assign(set, { status: next, managerId: by, triage: { outcome: b.outcome, note: String(b.note).trim(), by, at: now } });
      if (next === "closed") set.closedNote = `Triage: ${b.outcome}`;
      timeline.push(log(`triage:${b.outcome}`, b.note));
      notes.push({ to: c.complainantId, title: "Your concern has been reviewed", message: `Reference ${c.ref}: it has been reviewed${next === "closed" ? " and closed" : " and will be taken further"}.` });
      break;
    }
    case "flag": {
      if (!need("manager")) return fail("Forbidden", 403);
      if (!(["child_safety", "police", "sport_integrity"] as string[]).includes(b.kind) || c.flags.some((f) => f.kind === b.kind)) return fail("That flag is already raised");
      set.flags = [...c.flags, { kind: b.kind as Flag, raisedAt: now, raisedBy: by }]; timeline.push(log(`flag:${b.kind}`, b.note)); break;
    }
    case "resolve_flag": {
      if (!need("manager")) return fail("Forbidden", 403);
      const bad = validateFlagResolution(b); if (bad) return fail(bad);
      if (!c.flags.some((f) => f.kind === b.kind && !f.resolution)) return fail("There's no open flag of that kind");
      set.flags = c.flags.map((f) => (f.kind === b.kind ? { ...f, resolution: { type: b.type, to: b.to, reference: b.reference, note: b.note, at: now, by } } : f));
      timeline.push(log(`flag_resolved:${b.kind}`, b.type === "referred" ? `Referred to ${b.to}` : b.note)); break;
    }
    case "notify_respondent": {
      if (!need("manager")) return fail("Forbidden", 403);
      if (!c.respondentId) return fail("No member is recorded as the respondent");
      if (c.respondentNotifiedAt) return fail("The respondent has already been told");
      set.respondentNotifiedAt = now; set.shareComplainantIdentity = b.shareComplainantIdentity === true; timeline.push(log("respondent_notified"));
      notes.push({ to: c.respondentId, title: "A concern has been raised about you", message: `Reference ${c.ref}. You can see the allegation and respond under Concerns.` }); break;
    }
    case "assign_investigator": {
      if (!need("manager")) return fail("Forbidden", 403);
      if (c.status === "lodged" || c.status === "closed") return fail("Triage the case first");
      const bad = validateInvestigator(c, String(b.memberId ?? ""), managerIds); if (bad) return fail(bad);
      Object.assign(set, { investigatorId: String(b.memberId), status: "investigating" }); timeline.push(log("investigator_assigned"));
      notes.push({ to: String(b.memberId), title: "You have been asked to investigate a case", message: `Reference ${c.ref}.` }); break;
    }
    case "submit_findings": {
      if (!need("investigator")) return fail("Forbidden", 403);
      if (String(b.text ?? "").trim().length < 50) return fail("Write up the findings (at least 50 characters)");
      set.findings = { text: String(b.text).trim().slice(0, 8000), at: now, by }; timeline.push(log("findings_submitted")); break;
    }
    case "convene_panel": {
      if (!need("manager")) return fail("Forbidden", 403);
      if (!c.findings) return fail("The investigator hasn't submitted findings yet");
      if (c.status === "hearing" || c.status === "decided" || c.status === "closed") return fail("A panel has already been convened");
      const panel = Array.isArray(b.panel) ? b.panel.map(String) : [];
      const bad = validatePanel(c, panel, String(b.chairId ?? ""), managerIds); if (bad) return fail(bad);
      Object.assign(set, { panel, chairId: String(b.chairId), status: "hearing" }); timeline.push(log("panel_convened"));
      for (const p of panel) notes.push({ to: p, title: "You have been appointed to a hearing panel", message: `Reference ${c.ref}.` }); break;
    }
    case "propose_decision": {
      if (!need("panel") || !ids.includes(String(c.chairId))) return fail("Only the panel chair proposes the decision", 403);
      if (c.status !== "hearing") return fail("The case isn't at a hearing");
      if (c.decision && !c.decision.confirmedBy) return fail("A decision is already waiting for confirmation");
      const sanctions: Sanction[] = Array.isArray(b.sanctions) ? b.sanctions : [];
      const bad = validateDecision({ outcome: b.outcome, reasons: b.reasons, sanctions }); if (bad) return fail(bad);
      if (sanctions.some((s) => s.kind === "suspension") && !c.respondentId) return fail("A suspension needs the respondent recorded as a member");
      set.decision = { outcome: b.outcome, reasons: String(b.reasons).trim(), sanctions, proposedBy: by, proposedAt: now }; timeline.push(log("decision_proposed")); break;
    }
    case "confirm_decision": {
      if (!need("panel")) return fail("Forbidden", 403);
      const bad = canConfirmDecision(c, ids); if (bad) return fail(bad);
      const suspensionIds: string[] = [];
      const dec = c.decision as NonNullable<Case["decision"]>;
      if (c.respondentId) {
        const member = (await db.collection("members").findOne({ memberId: c.respondentId })) as Doc | null;
        for (const s of dec.sanctions.filter((x): x is Extract<Sanction, { kind: "suspension" }> => x.kind === "suspension")) {
          const suspensionId = `sus-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
          await db.collection("member_suspensions").insertOne({
            suspensionId, memberId: c.respondentId, memberName: `${member?.personalInfo?.firstName ?? ""} ${member?.personalInfo?.lastName ?? ""}`.trim(),
            clubId: c.clubId ?? "", associationId: c.associationId ?? "", appliesTo: s.appliesTo, from: s.from, ...(s.to ? { to: s.to } : {}),
            reason: `Upheld at hearing, case ${c.ref}: ${dec.reasons}`.slice(0, 1000), decisionRef: c.ref, status: "active",
            steps: [{ action: "impose", by, byName: session.name, at: now, reason: `Panel decision, case ${c.ref}` }], imposedBy: by, createdAt: now, updatedAt: now,
          });
          suspensionIds.push(suspensionId);
        }
      }
      set.decision = { ...dec, confirmedBy: by, confirmedAt: now, ...(suspensionIds.length ? { suspensionIds } : {}) }; set.status = "decided";
      timeline.push(log("decision_confirmed"));
      notes.push({ to: c.complainantId, title: "A decision has been made", message: `Reference ${c.ref}: the outcome is ${dec.outcome.replace("_", " ")}.` });
      notes.push({ to: c.respondentId, title: "A decision has been made", message: `Reference ${c.ref}: the outcome is ${dec.outcome.replace("_", " ")}.` }); break;
    }
    case "escalate": {
      if (!need("manager")) return fail("Forbidden", 403);
      const next = NEXT_LEVEL[c.level]; if (!next) return fail("There's no higher level to escalate to");
      if (String(b.reason ?? "").trim().length < MIN_TEXT) return fail("Say why it's being escalated");
      Object.assign(set, { level: next }); set.managerId = undefined; timeline.push(log(`escalated:${next}`, b.reason)); break;
    }
    case "close": {
      if (!need("manager")) return fail("Forbidden", 403);
      if (c.status === "closed") return fail("Already closed");
      const why = canClose(c); if (why) return fail(why);
      if (String(b.note ?? "").trim().length < 5) return fail("Add a closing note");
      Object.assign(set, { status: "closed", closedNote: String(b.note).trim() }); timeline.push(log("closed", b.note));
      notes.push({ to: c.complainantId, title: "Your concern has been closed", message: `Reference ${c.ref}.` }); break;
    }
    default: return fail("Unknown action");
  }

  const update: Doc = { $set: set, $push: { timeline: { $each: timeline } } };
  if ("managerId" in set && set.managerId === undefined) { delete set.managerId; update.$unset = { managerId: "" }; }
  await db.collection(CASES).updateOne({ caseId: c.caseId }, update);
  for (const n of notes) if (n.to) await notifyMember(db, n.to, { key: `${c.caseId}:${b.action}`, title: n.title, message: n.message, clubId: c.clubId, link: "/admin/integrity-cases", type: "integrity" });
  const fresh = (await db.collection(CASES).findOne({ caseId: c.caseId })) as unknown as Case & { accessKeyHash?: string };
  const { accessKeyHash, ...rest } = strip(fresh); void accessKeyHash;
  return NextResponse.json({ case: view(rest as Case, rolesFor(rest as Case, { userId: session.userId, memberId: r.me, role: session.role, clubId: session.clubId, associationId: session.associationId })) });
}

export const POST = auditedRoute(POST_handler);
