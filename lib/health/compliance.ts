// lib/health/compliance.ts
// The compliance half of a club's health report: safety credentials, guardian consent for children, privacy
// requests and data breaches. Pure: give it what the club holds and it returns checks in the same shape as the
// data-quality checks, so one screen shows both.

import { effectiveStatus, type Stored } from "@/lib/credentials/rules";
import { needsGuardianConsent, activePurposes, type Purpose } from "@/lib/privacy/consent";
import { isOpen as requestOpen } from "@/lib/privacy/rules";
import { isClosed as incidentClosed } from "@/lib/privacy/breach";
import type { CheckResult, Issue } from "@/lib/health/clubHealth";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const EXPIRING_DAYS = 30;
export const PENDING_STALE_DAYS = 14;
const MAX_LISTED = 50;

export interface ComplianceInput {
  /** Credentials for people at the club. */
  credentials: Doc[];
  /** Active members holding a coach or team manager role at the club (memberId, name). */
  staff: { memberId: string; name: string }[];
  /** Active members (full records are fine). */
  members: Doc[];
  /** Guardian consents for the club's children, any status. */
  consents: Doc[];
  privacyRequests: Doc[];
  incidents: Doc[];
  now?: Date;
}

const nameOf = (m: Doc) => `${m?.personalInfo?.firstName ?? ""} ${m?.personalInfo?.lastName ?? ""}`.trim() || String(m?.memberId ?? "Unknown");
const days = (iso: string, now: Date) => Math.floor((now.getTime() - Date.parse(iso)) / 86_400_000);

export function assessCompliance(i: ComplianceInput): CheckResult[] {
  const now = i.now ?? new Date();
  const out: Record<string, Issue[]> = { "staff-child-safety": [], "credential-expiry": [], "credential-pending": [], "child-consent": [], "privacy-overdue": [], "breach-open": [] };

  // People running teams need a current child-safety induction.
  const safe = new Set(i.credentials.filter((c) => c.kind === "safety" && c.scheme === "child-safety" && ["verified", "expiring"].includes(effectiveStatus({ status: c.status as Stored, expiresOn: c.expiresOn }, now))).map((c) => String(c.memberId)));
  for (const s of i.staff) if (!safe.has(s.memberId)) out["staff-child-safety"].push({ check: "staff-child-safety" as never, memberId: s.memberId, name: s.name, detail: "No current child-safety induction on record" });

  for (const c of i.credentials) {
    const st = effectiveStatus({ status: c.status as Stored, expiresOn: c.expiresOn }, now);
    if (st === "expired") out["credential-expiry"].push({ check: "credential-expiry" as never, memberId: String(c.memberId), name: String(c.memberName ?? c.memberId), detail: `${c.label} expired ${new Date(c.expiresOn).toLocaleDateString("en-AU")}` });
    else if (st === "expiring" && c.expiresOn && Date.parse(c.expiresOn) - now.getTime() <= EXPIRING_DAYS * 86_400_000) out["credential-expiry"].push({ check: "credential-expiry" as never, memberId: String(c.memberId), name: String(c.memberName ?? c.memberId), detail: `${c.label} expires ${new Date(c.expiresOn).toLocaleDateString("en-AU")}` });
    if (c.status === "pending" && c.createdAt && days(String(c.createdAt), now) >= PENDING_STALE_DAYS) out["credential-pending"].push({ check: "credential-pending" as never, memberId: String(c.memberId), name: String(c.memberName ?? c.memberId), detail: `${c.label} waiting ${days(String(c.createdAt), now)} days for verification` });
  }

  // Children who need a guardian's consent for membership and have none on record.
  const byChild = new Map<string, Doc[]>();
  for (const c of i.consents) byChild.set(String(c.memberId), [...(byChild.get(String(c.memberId)) ?? []), c]);
  for (const m of i.members) {
    if (!needsGuardianConsent(m?.personalInfo?.dateOfBirth, m?.address?.country ?? m?.country, now)) continue;
    const active = activePurposes((byChild.get(String(m.memberId)) ?? []) as never);
    if (!active.has("membership" as Purpose)) out["child-consent"].push({ check: "child-consent" as never, memberId: String(m.memberId), name: nameOf(m), detail: "No guardian consent recorded" });
  }

  for (const r of i.privacyRequests) {
    if (requestOpen(String(r.status)) && Date.parse(String(r.dueAt)) < now.getTime()) out["privacy-overdue"].push({ check: "privacy-overdue" as never, memberId: String(r.subjectMemberId), name: String(r.subjectName ?? r.subjectMemberId), detail: `Privacy request ${days(String(r.dueAt), now)} day(s) past its 30-day deadline` });
  }
  for (const b of i.incidents) {
    if (!incidentClosed(String(b.status))) out["breach-open"].push({ check: "breach-open" as never, name: String(b.title), detail: `Data breach ${String(b.status).replace(/_/g, " ")}, aware ${new Date(b.becameAwareAt).toLocaleDateString("en-AU")}` });
  }

  const defs: { id: string; title: string; severity: CheckResult["severity"]; why: string }[] = [
    { id: "breach-open", title: "Open data breaches", severity: "high", why: "Notification deadlines run from when you became aware. See the Data Breach Register." },
    { id: "privacy-overdue", title: "Overdue privacy requests", severity: "high", why: "People are entitled to a reply within 30 days." },
    { id: "staff-child-safety", title: "Coaches and managers without a child-safety induction", severity: "high", why: "Anyone running a team with children needs a current child-safety induction." },
    { id: "child-consent", title: "Children without guardian consent", severity: "medium", why: "Under the age of consent, a parent or guardian has to agree to how information is used." },
    { id: "credential-expiry", title: "Credentials expired or expiring within 30 days", severity: "medium", why: "Expired accreditation can make someone ineligible to be appointed." },
    { id: "credential-pending", title: "Credentials waiting for verification", severity: "low", why: "Lodged more than two weeks ago and still not verified." },
  ];
  return defs.map((d) => ({ ...d, id: d.id as never, count: out[d.id].length, issues: out[d.id].slice(0, MAX_LISTED) }));
}
