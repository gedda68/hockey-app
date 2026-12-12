// lib/privacy/dataMap.ts
// Where personal information about a member lives, and what happens to it on a copy-of-my-data request and on
// erasure. Exports and erasure both run from this list, so a collection that is not here is never touched
// silently: the privacy coverage report lists any collection holding member ids that is missing.
//
// onErasure:
//   delete     the documents go (and any file they point to)
//   anonymise  the documents stay but the personal fields are removed or replaced
//   retain     the documents stay, with the reason (law, safety, legal claims) shown to the person
//
// Retained records keep the member id, but the member record itself is anonymised, so what remains no longer
// identifies the person (APP 11.2 / GDPR Art 17(3) and Art 4(5) pseudonymisation).

export type Category = "identity" | "contact" | "health" | "financial" | "sport" | "safeguarding" | "governance" | "technical" | "communications";
export type ErasureMode = "delete" | "anonymise" | "retain";

export interface Via { from: string; localField: string; foreignField: string }

export interface Source {
  collection: string;
  label: string;
  category: Category;
  /** Field paths that hold the subject's id. */
  match: string[];
  /** "user" when the paths hold the login id (userId) rather than the member id. */
  keyedBy?: "member" | "user";
  /** Child documents found through a parent (evidence files hang off an exemption or credential). */
  via?: Via;
  sensitive?: boolean;
  /** true: included in a copy of the data. "review": held back for a person to assess (opinions of others). */
  export: boolean | "review";
  /** Fields never included in an export (secrets, other people's data). */
  stripFromExport?: string[];
  onErasure: ErasureMode;
  anonymise?: { set?: Record<string, unknown>; unset?: string[] };
  /** Public files named by these fields are removed from disk on erasure. */
  files?: string[];
  retain?: { reason: string; ground: "legal_obligation" | "legal_claims" | "safety_integrity" | "sporting_record"; years?: number };
  /** Needs a person to look (free text that may name the subject). */
  manualReview?: string;
}

const SECRETS = ["_id", "passwordHash", "password", "resetToken", "tokens", "mfaSecret"];
const MEMBER_ERASED = { "personalInfo.firstName": "Former", "personalInfo.lastName": "member", "personalInfo.displayName": "Former member", "membership.status": "Inactive" };

export const SOURCES: Source[] = [
  {
    collection: "members", label: "Your member record", category: "identity", match: ["memberId"], sensitive: true, export: true, stripFromExport: ["_id"],
    onErasure: "anonymise",
    anonymise: {
      set: MEMBER_ERASED,
      unset: ["personalInfo.dateOfBirth", "personalInfo.photoUrl", "personalInfo.salutation", "contact", "address", "socialMedia", "healthcare", "emergencyContacts", "medical", "playerInfo", "familyRelationships", "fanPreferences", "notificationPrefs", "lockedFields"],
    },
    files: ["personalInfo.photoUrl"],
  },
  { collection: "users", label: "Your login", category: "technical", match: ["memberId"], export: true, stripFromExport: SECRETS, onErasure: "delete" },
  { collection: "member_notifications", label: "Notifications sent to you", category: "communications", match: ["memberId"], export: true, stripFromExport: ["_id"], onErasure: "delete" },
  { collection: "notification_deliveries", label: "Delivery log of emails, texts and messages", category: "communications", match: ["memberId"], export: true, stripFromExport: ["_id"], onErasure: "delete" },
  { collection: "reminder_log", label: "Reminders sent to you", category: "communications", match: ["memberId"], export: true, stripFromExport: ["_id"], onErasure: "delete" },
  { collection: "member_availability", label: "Dates you marked unavailable", category: "sport", match: ["memberId"], export: true, stripFromExport: ["_id"], onErasure: "delete" },
  { collection: "member_change_logs", label: "Changes to your profile", category: "identity", match: ["memberId"], export: true, stripFromExport: ["_id"], onErasure: "delete" },
  { collection: "member_audit_log", label: "Changes made to your record by administrators", category: "governance", match: ["memberId"], export: true, stripFromExport: ["_id"], onErasure: "anonymise", anonymise: { unset: ["before", "after", "changes", "values"] } },
  { collection: "chat_members", label: "Chats you belong to", category: "communications", match: ["memberId"], export: true, stripFromExport: ["_id"], onErasure: "delete" },
  { collection: "chat_messages", label: "Messages you sent in chats", category: "communications", match: ["senderId"], export: "review", stripFromExport: ["_id", "sealed"], onErasure: "delete", manualReview: "Messages are stored encrypted and are read by people in the chat, so a person looks before they are released." },
  { collection: "chat_attachments", label: "Pictures you sent in chats", category: "communications", match: ["uploaderId"], export: "review", stripFromExport: ["_id", "data"], onErasure: "delete" },
  { collection: "chat_reports", label: "Chat messages you reported", category: "safeguarding", match: ["reportedBy"], export: false, stripFromExport: ["_id", "sealed"], onErasure: "retain", retain: { reason: "A report about a chat message may be needed to show that a safety concern was looked into.", ground: "safety_integrity", years: 1 } },
  { collection: "member_follows", label: "Teams, clubs and people you follow", category: "sport", match: ["memberId"], export: true, stripFromExport: ["_id"], onErasure: "delete" },
  { collection: "volunteer_signups", label: "Volunteer shifts", category: "sport", match: ["memberId"], export: true, stripFromExport: ["_id"], onErasure: "delete" },
  { collection: "survey_invites", label: "Survey invitations", category: "communications", match: ["memberId"], export: true, stripFromExport: ["_id"], onErasure: "delete" },
  { collection: "member_credentials", label: "Coaching, umpiring and safety credentials", category: "safeguarding", match: ["memberId"], export: true, stripFromExport: ["_id", "steps"], onErasure: "anonymise", anonymise: { set: { memberName: "Former member" }, unset: ["statement", "origin"] },
    retain: { reason: "Credential history may be needed to show a person was properly accredited and cleared to work with children.", ground: "safety_integrity", years: 7 } },
  { collection: "credential_evidence", label: "Credential certificates you uploaded", category: "safeguarding", match: ["credentialId"], via: { from: "member_credentials", localField: "credentialId", foreignField: "credentialId" }, sensitive: true, export: true, stripFromExport: ["_id", "views", "data"], onErasure: "delete" },
  { collection: "selection_exemptions", label: "Selection exemption requests", category: "sport", match: ["memberId"], sensitive: true, export: true, stripFromExport: ["_id", "steps"], onErasure: "anonymise", anonymise: { set: { memberName: "Former member" }, unset: ["statement"] } },
  { collection: "exemption_evidence", label: "Medical and other evidence you uploaded", category: "health", match: ["exemptionId"], via: { from: "selection_exemptions", localField: "exemptionId", foreignField: "exemptionId" }, sensitive: true, export: true, stripFromExport: ["_id", "views", "data"], onErasure: "delete" },
  { collection: "rep_nominations", label: "Representative nominations", category: "sport", match: ["memberId", "playerId"], export: true, stripFromExport: ["_id"], onErasure: "anonymise", anonymise: { set: { memberName: "Former member" }, unset: ["playerSnapshot", "notes"] } },
  { collection: "selection_scores", label: "Selector scores and comments about you", category: "sport", match: ["memberId", "nomineeId"], export: "review", onErasure: "retain",
    retain: { reason: "Selection scores are kept so selection decisions can be reviewed on appeal. They are opinions of selectors, so a person checks them before any copy is released.", ground: "legal_claims", years: 1 } },
  { collection: "member_suspensions", label: "Suspensions and tribunal outcomes", category: "safeguarding", match: ["memberId"], sensitive: true, export: true, stripFromExport: ["_id"], onErasure: "retain",
    retain: { reason: "Suspension and tribunal records are kept to keep other people safe and to defend legal claims.", ground: "safety_integrity", years: 7 } },
  { collection: "club_incidents", label: "Incident and conduct reports", category: "safeguarding", match: ["reportedBy"], export: "review", onErasure: "retain", manualReview: "Reports name people in free text. Search by name before releasing or erasing.",
    retain: { reason: "Conduct and child-safety reports are confidential and kept for safety and legal reasons.", ground: "safety_integrity", years: 7 } },
  { collection: "payments", label: "Payments", category: "financial", match: ["memberId"], export: true, stripFromExport: ["_id", "stripeRaw", "gatewayResponse"], onErasure: "retain",
    retain: { reason: "Financial records must be kept for 7 years for tax and audit purposes.", ground: "legal_obligation", years: 7 } },
  { collection: "registrations", label: "Registrations", category: "financial", match: ["memberId"], export: true, stripFromExport: ["_id"], onErasure: "retain",
    retain: { reason: "Registration and fee records are kept for 7 years for tax and audit purposes, and for insurance.", ground: "legal_obligation", years: 7 } },
  { collection: "member_tournament_fees", label: "Tournament fees", category: "financial", match: ["memberId"], export: true, stripFromExport: ["_id"], onErasure: "retain",
    retain: { reason: "Financial records must be kept for 7 years for tax and audit purposes.", ground: "legal_obligation", years: 7 } },
  { collection: "fixture_lineups", label: "Match team sheets", category: "sport", match: ["players.memberId"], export: false, onErasure: "retain",
    retain: { reason: "Match records are kept so results and competition history stay correct. Your name is removed from your member record, so they no longer identify you.", ground: "sporting_record" } },
  { collection: "member_playing_history", label: "Playing history", category: "sport", match: ["memberId"], export: true, stripFromExport: ["_id"], onErasure: "retain",
    retain: { reason: "Playing history is a sporting record. It is linked only to an anonymised member record after erasure.", ground: "sporting_record" } },
  { collection: "role_appointments", label: "Club and association office-holder history", category: "governance", match: ["memberId"], export: true, stripFromExport: ["_id"], onErasure: "retain",
    retain: { reason: "Records of who held office are kept for governance and to meet association obligations.", ground: "legal_obligation", years: 7 } },
  { collection: "role_requests", label: "Role requests", category: "governance", match: ["memberId", "requestedBy"], export: true, stripFromExport: ["_id"], onErasure: "delete" },
  { collection: "members_merged_backup", label: "Copies of duplicate records merged into yours", category: "identity", match: ["memberId", "mergedInto"], sensitive: true, export: true, stripFromExport: ["_id"], onErasure: "delete" },
  { collection: "member_merge_log", label: "Record of duplicate members merged", category: "governance", match: ["survivorId", "removedIds"], export: false, onErasure: "retain",
    retain: { reason: "The merge log holds only member ids and the reason for the merge, which no longer identify you once your record is anonymised.", ground: "legal_claims" } },
  { collection: "platform_audit_log", label: "Security and change log entries made by you", category: "technical", match: ["userId"], keyedBy: "user", export: "review", onErasure: "anonymise", anonymise: { set: { userEmail: "erased-user" }, unset: ["actorScope.role"] },
    retain: { reason: "The log of what changed and when is kept for security and accountability. Your email is removed from it.", ground: "legal_obligation", years: 7 } },
];

/** Every collection the map knows about, including parents used to reach child collections. */
export const mapped = (): Set<string> => new Set(SOURCES.map((s) => s.collection));

/** A Mongo filter that finds this person's documents in a source, given the ids to match. */
export function filterFor(s: Source, ids: string[]): Record<string, unknown> {
  const clean = ids.filter(Boolean);
  if (!clean.length) return { _id: { $exists: false } };
  return clean.length === 1 && s.match.length === 1 ? { [s.match[0]]: clean[0] } : { $or: s.match.map((f) => ({ [f]: { $in: clean } })) };
}

/** Top-level and dotted fields removed from an exported document (secrets are always removed). */
export function stripFields(doc: Record<string, unknown>, fields: string[] = []): Record<string, unknown> {
  const out: Record<string, unknown> = JSON.parse(JSON.stringify(doc));
  for (const f of [...SECRETS, ...fields]) {
    const parts = f.split(".");
    let cur: unknown = out;
    for (let i = 0; i < parts.length - 1; i++) cur = cur && typeof cur === "object" ? (cur as Record<string, unknown>)[parts[i]] : undefined;
    if (cur && typeof cur === "object") delete (cur as Record<string, unknown>)[parts[parts.length - 1]];
  }
  return out;
}

export const sourceByCollection = (c: string): Source | undefined => SOURCES.find((s) => s.collection === c);
