// F2 — Conflict-of-interest (club + immediate family on roster) and register availability.

import type { Db } from "mongodb";
import { dayInZone } from "@/lib/member/availability";
import { unavailableOnDay } from "@/lib/member/availabilityLookup";

import { findRegisterRow } from "@/lib/officiating/findRegisterRow";
import { DEFAULT_RULES, isTournamentCompetition, spanOfStarts, timeRuleIssues, tournamentSpanIssues, type OfficialRules, type OtherMatch, type TournamentSpan } from "@/lib/officiating/officialRules";

export type CoiIssueCode =
  | "own_club"
  | "family_on_roster"
  | "official_unavailable"
  | "limited_availability"
  | "member_marked_unavailable"
  | "no_register_match"
  | "family_check_skipped"
  | "too_close_to_other_match"
  | "double_booked"
  | "tournament_exclusive"
  | "travel_time"
  | "too_many_venues";

export type CoiIssueSeverity = "block" | "warn";

export interface CoiIssue {
  code: CoiIssueCode;
  severity: CoiIssueSeverity;
  message: string;
}

/** Word-boundary match for immediate-family labels on relationship strings. */
const IMMEDIATE_FAMILY_RE =
  /\b(spouse|partner|husband|wife|married|parent|mother|father|mum|dad|mom|child|son|daughter|sibling|brother|sister|stepson|stepdaughter|stepchild|stepmother|stepfather|step[-\s]?(mother|father|son|daughter|child|brother|sister))\b/i;

export function isImmediateFamilyRelationship(rel: {
  relationshipType?: string;
  forwardRelation?: string;
  reverseRelation?: string;
}): boolean {
  const blob = [rel.relationshipType, rel.forwardRelation, rel.reverseRelation]
    .filter(Boolean)
    .join(" ");
  return IMMEDIATE_FAMILY_RE.test(blob);
}

export function memberPrimaryClubIdFromDoc(member: unknown): string | null {
  if (!member || typeof member !== "object") return null;
  const o = member as Record<string, unknown>;
  const top = o.clubId;
  if (typeof top === "string" && top.trim()) return top.trim();
  const mem = o.membership as Record<string, unknown> | undefined;
  const nested = mem?.clubId;
  if (typeof nested === "string" && nested.trim()) return nested.trim();
  return null;
}

export function immediateFamilyRelatedMemberIds(member: unknown): Set<string> {
  const ids = new Set<string>();
  if (!member || typeof member !== "object") return ids;
  const rels = (member as { familyRelationships?: unknown }).familyRelationships;
  if (!Array.isArray(rels)) return ids;
  for (const r of rels) {
    if (!r || typeof r !== "object") continue;
    const o = r as Record<string, unknown>;
    if (
      !isImmediateFamilyRelationship({
        relationshipType: String(o.relationshipType ?? ""),
        forwardRelation: String(o.forwardRelation ?? ""),
        reverseRelation: String(o.reverseRelation ?? ""),
      })
    ) {
      continue;
    }
    const id = o.relatedMemberId;
    if (typeof id === "string" && id.trim()) ids.add(id.trim());
  }
  return ids;
}

export function activeRosterMemberIds(team: { roster?: unknown }): Set<string> {
  const out = new Set<string>();
  if (!Array.isArray(team.roster)) return out;
  for (const r of team.roster) {
    if (!r || typeof r !== "object") continue;
    const row = r as { memberId?: unknown; status?: unknown };
    const status = typeof row.status === "string" ? row.status : "";
    if (status && status !== "active") continue;
    const mid = row.memberId;
    if (typeof mid === "string" && mid.trim()) {
      out.add(mid.trim());
    }
  }
  return out;
}

export function registerIndicatesUnavailable(
  register: {
    allocationAvailability?: string;
    unavailableUntil?: string | null;
  },
  now: Date = new Date(),
): boolean {
  if (register.allocationAvailability === "unavailable") return true;
  const until = register.unavailableUntil;
  if (!until || typeof until !== "string") return false;
  const t = Date.parse(until);
  if (Number.isNaN(t)) return false;
  return t > now.getTime();
}

export function resolvePrimaryClubId(
  register: Record<string, unknown> | null | undefined,
  memberDoc: unknown,
): string | null {
  const fromReg = register?.primaryClubId;
  if (typeof fromReg === "string" && fromReg.trim()) return fromReg.trim();
  return memberPrimaryClubIdFromDoc(memberDoc);
}

async function findActiveRegister(
  db: Db,
  associationId: string,
  umpireId: string,
): Promise<Record<string, unknown> | null> {
  return findRegisterRow(db, associationId, umpireId);
}

type Doc = Record<string, unknown>;

/** Find the member a register row stands for when it has no memberId of its own. */
async function memberBehindRegister(db: Db, register: Doc, umpireId: string): Promise<{ memberId: string; doc: unknown } | null> {
  try {
    const byId = await db.collection("members").findOne({ memberId: umpireId });
    if (byId) return { memberId: umpireId, doc: byId };
    const emails = [register.email, (register.contact as Doc | undefined)?.email, (register.contact as Doc | undefined)?.primaryEmail]
      .filter((e): e is string => typeof e === "string" && e.includes("@")).map((e) => e.trim().toLowerCase());
    for (const email of emails) {
      const m = (await db.collection("members").findOne({ $or: [{ "contact.email": email }, { "contact.primaryEmail": email }] })) as Doc | null;
      if (m && typeof m.memberId === "string") return { memberId: m.memberId, doc: m };
    }
  } catch { /* leave the check skipped */ }
  return null;
}

/** Family links are not always recorded both ways: does anyone on the rosters list this official as immediate family? */
async function rosterListsAsFamily(db: Db, rosterIds: string[], officialMemberId: string): Promise<boolean> {
  try {
    const rows = (await db.collection("members").find({ memberId: { $in: rosterIds }, "familyRelationships.relatedMemberId": officialMemberId }).project({ familyRelationships: 1 }).limit(50).toArray()) as Doc[];
    return rows.some((m) => immediateFamilyRelatedMemberIds({ familyRelationships: (m.familyRelationships as unknown[] | undefined)?.filter((r) => (r as Doc)?.relatedMemberId === officialMemberId) }).has(officialMemberId));
  } catch { return false; }
}

export type ProposedUmpireSlot = {
  umpireType: string;
  umpireId: string;
  coiOverride?: boolean;
  coiOverrideReason?: string;
  /** When true, COI and availability rules are not applied (F3 standby). */
  isStandby?: boolean;
};

export type SlotEvaluation = {
  index: number;
  umpireId: string;
  blockingIssues: CoiIssue[];
  warnings: CoiIssue[];
};

export async function evaluateFixtureUmpireAssignments(
  db: Db,
  input: {
    associationId: string;
    homeTeamId: string;
    awayTeamId: string;
    proposedUmpires: ProposedUmpireSlot[];
    /** The match's start; when given, officials who marked themselves unavailable that day get a warning. */
    scheduledStart?: string | null;
    /** The fixture being allocated, so it isn't counted against itself, and its competition (for tournament rules). */
    fixtureId?: string;
    seasonCompetitionId?: string;
    /** Where the match is played; read from the fixture when not given. */
    venueName?: string | null;
    now?: Date;
  },
): Promise<{ slots: SlotEvaluation[] }> {
  const now = input.now ?? new Date();
  const { associationId, homeTeamId, awayTeamId, proposedUmpires } = input;

  const [homeTeam, awayTeam] = await Promise.all([
    db.collection("teams").findOne({ teamId: homeTeamId }),
    db.collection("teams").findOne({ teamId: awayTeamId }),
  ]);

  const homeDoc = homeTeam as unknown as { clubId?: string; roster?: unknown[] } | null;
  const awayDoc = awayTeam as unknown as { clubId?: string; roster?: unknown[] } | null;

  const homeClub =
    homeDoc && typeof homeDoc.clubId === "string" ? homeDoc.clubId.trim() : "";
  const awayClub =
    awayDoc && typeof awayDoc.clubId === "string" ? awayDoc.clubId.trim() : "";

  const rosterUnion = new Set<string>();
  if (homeDoc) {
    for (const id of activeRosterMemberIds(homeDoc)) {
      rosterUnion.add(id);
    }
  }
  if (awayDoc) {
    for (const id of activeRosterMemberIds(awayDoc)) {
      rosterUnion.add(id);
    }
  }

  const matchDay = dayInZone(input.scheduledStart);
  const markedUnavailable = await unavailableOnDay(
    db,
    proposedUmpires.filter((u) => !u.isStandby).map((u) => u.umpireId?.trim() ?? ""),
    matchDay,
  );
  const unavailableWarning = (e: { from: string; to: string; note?: string }): CoiIssue => ({
    code: "member_marked_unavailable",
    severity: "warn",
    message: `Marked themselves unavailable on this date${e.note ? ` (“${e.note}”)` : ""}.`,
  });

  // Time rules: the association's minimum gap and tournament exclusivity, against everything else these officials are on.
  const rulesDoc = await db.collection("association_official_rules").findOne({ associationId });
  const rules: OfficialRules = { ...DEFAULT_RULES, ...(rulesDoc ? { minGapMinutes: Number(rulesDoc.minGapMinutes ?? DEFAULT_RULES.minGapMinutes), tournamentExclusive: rulesDoc.tournamentExclusive !== false, enforcement: rulesDoc.enforcement === "warn" ? "warn" as const : "block" as const, travelGapMinutes: Number(rulesDoc.travelGapMinutes ?? DEFAULT_RULES.travelGapMinutes), maxVenuesPerDay: Number(rulesDoc.maxVenuesPerDay ?? DEFAULT_RULES.maxVenuesPerDay) } : {}) };
  const othersByOfficial = new Map<string, OtherMatch[]>();
  const spansByOfficial = new Map<string, TournamentSpan[]>();
  let thisIsTournament = false;
  // Where this match is played, for the travel rules: given, or read from the fixture being allocated.
  let thisVenue: string | null = input.venueName ?? null;
  if (!thisVenue && input.fixtureId) thisVenue = ((await db.collection("league_fixtures").findOne({ fixtureId: input.fixtureId }, { projection: { venueName: 1 } }))?.venueName as string | undefined) ?? null;
  if (input.scheduledStart && Number.isFinite(Date.parse(input.scheduledStart))) {
    const t0 = Date.parse(input.scheduledStart);
    const ids = [...new Set(proposedUmpires.filter((u) => !u.isStandby).map((u) => u.umpireId?.trim() ?? "").filter(Boolean))];
    const near = ids.length ? await db.collection("league_fixtures").find({ "umpires.umpireId": { $in: ids }, scheduledStart: { $gte: new Date(t0 - 36 * 3600_000).toISOString(), $lte: new Date(t0 + 36 * 3600_000).toISOString() }, status: { $nin: ["cancelled"] }, ...(input.fixtureId ? { fixtureId: { $ne: input.fixtureId } } : {}) }, { projection: { fixtureId: 1, seasonCompetitionId: 1, scheduledStart: 1, umpires: 1, venueName: 1 } }).limit(500).toArray() : [];
    const compIds = [...new Set([...near.map((f) => String(f.seasonCompetitionId)), ...(input.seasonCompetitionId ? [input.seasonCompetitionId] : [])])];
    const comps = compIds.length ? await db.collection("season_competitions").find({ seasonCompetitionId: { $in: compIds } }, { projection: { seasonCompetitionId: 1, isTournament: 1, name: 1, displayName: 1 } }).toArray() : [];
    const tourney = new Map(comps.map((c) => [String(c.seasonCompetitionId), isTournamentCompetition(c as { isTournament?: unknown; name?: unknown; displayName?: unknown })]));
    thisIsTournament = input.seasonCompetitionId ? tourney.get(input.seasonCompetitionId) === true : false;
    for (const f of near) {
      for (const u of (f.umpires as { umpireId?: string; isStandby?: boolean; allocationStatus?: string }[] | undefined) ?? []) {
        const id = String(u.umpireId ?? "");
        if (!id || !ids.includes(id) || u.isStandby || u.allocationStatus === "declined") continue;
        othersByOfficial.set(id, [...(othersByOfficial.get(id) ?? []), { fixtureId: String(f.fixtureId), seasonCompetitionId: String(f.seasonCompetitionId), start: String(f.scheduledStart), tournament: tourney.get(String(f.seasonCompetitionId)) === true, venue: (f.venueName as string | undefined) ?? null }]);
      }
    }
    // Tournaments they are on, wherever the match falls: they are away for the tournament's whole run.
    const wide = ids.length ? await db.collection("league_fixtures").find({ "umpires.umpireId": { $in: ids }, scheduledStart: { $gte: new Date(t0 - 21 * 86400_000).toISOString(), $lte: new Date(t0 + 21 * 86400_000).toISOString() }, status: { $nin: ["cancelled"] } }, { projection: { seasonCompetitionId: 1, umpires: 1, scheduledStart: 1 } }).limit(1000).toArray() : [];
    const wideComps = [...new Set(wide.map((f) => String(f.seasonCompetitionId)).filter((c) => !tourney.has(c)))];
    if (wideComps.length) {
      const more = await db.collection("season_competitions").find({ seasonCompetitionId: { $in: wideComps } }, { projection: { seasonCompetitionId: 1, isTournament: 1, name: 1, displayName: 1 } }).toArray();
      for (const c of more) { tourney.set(String(c.seasonCompetitionId), isTournamentCompetition(c as { isTournament?: unknown; name?: unknown; displayName?: unknown })); comps.push(c); }
    }
    const nameOfComp = new Map(comps.map((c) => [String(c.seasonCompetitionId), String(c.displayName ?? c.name ?? c.seasonCompetitionId)]));
    const attended = new Map<string, Set<string>>();
    for (const f of wide) {
      const cid = String(f.seasonCompetitionId);
      if (tourney.get(cid) !== true) continue;
      for (const u of (f.umpires as { umpireId?: string; isStandby?: boolean; allocationStatus?: string }[] | undefined) ?? []) {
        const id = String(u.umpireId ?? "");
        if (!id || !ids.includes(id) || u.isStandby || u.allocationStatus === "declined") continue;
        attended.set(cid, new Set([...(attended.get(cid) ?? []), id]));
      }
    }
    const tComps = [...attended.keys()];
    if (tComps.length) {
      const all = await db.collection("league_fixtures").find({ seasonCompetitionId: { $in: tComps }, status: { $nin: ["cancelled"] } }, { projection: { seasonCompetitionId: 1, scheduledStart: 1 } }).limit(3000).toArray();
      for (const cid of tComps) {
        const span = spanOfStarts(all.filter((f) => String(f.seasonCompetitionId) === cid).map((f) => f.scheduledStart as string));
        if (!span) continue;
        for (const id of attended.get(cid) ?? []) spansByOfficial.set(id, [...(spansByOfficial.get(id) ?? []), { seasonCompetitionId: cid, name: nameOfComp.get(cid) ?? cid, ...span }]);
      }
    }
  }

  const slots: SlotEvaluation[] = [];

  for (let index = 0; index < proposedUmpires.length; index++) {
    const slot = proposedUmpires[index];
    const umpireId = slot.umpireId?.trim() ?? "";
    const blockingIssues: CoiIssue[] = [];
    const warnings: CoiIssue[] = [];

    if (!umpireId) {
      slots.push({ index, umpireId: slot.umpireId, blockingIssues, warnings });
      continue;
    }

    if (slot.isStandby) {
      slots.push({ index, umpireId, blockingIssues, warnings });
      continue;
    }

    if (input.scheduledStart) {
      for (const i of timeRuleIssues({ start: input.scheduledStart, seasonCompetitionId: input.seasonCompetitionId ?? "", tournament: thisIsTournament, venue: thisVenue, others: othersByOfficial.get(umpireId) ?? [], rules })) {
        (rules.enforcement === "block" ? blockingIssues : warnings).push({ code: i.code, severity: rules.enforcement, message: i.message });
      }
      // Away for the tournament's whole run, not only the days they have a match (one message if the same-day rule already said so).
      const said = [...blockingIssues, ...warnings].some((x) => x.code === "tournament_exclusive");
      if (!said) for (const i of tournamentSpanIssues({ start: input.scheduledStart, seasonCompetitionId: input.seasonCompetitionId ?? "", spans: spansByOfficial.get(umpireId) ?? [], rules })) {
        (rules.enforcement === "block" ? blockingIssues : warnings).push({ code: i.code, severity: rules.enforcement, message: i.message });
      }
    }

    const register = await findActiveRegister(db, associationId, umpireId);

    // Self-reported unavailability. The id on the slot is usually the member id; an umpire number is
    // resolved through the register row's member.
    const regMember = typeof register?.memberId === "string" ? register.memberId.trim() : "";
    const own = markedUnavailable.get(umpireId) ?? (regMember && regMember !== umpireId ? (await unavailableOnDay(db, [regMember], matchDay)).get(regMember) : undefined);
    if (own) warnings.push(unavailableWarning(own));

    if (!register) {
      warnings.push({
        code: "no_register_match",
        severity: "warn",
        message:
          "No active official register row matches this umpireId; automated club/family checks were skipped.",
      });
      slots.push({ index, umpireId, blockingIssues, warnings });
      continue;
    }

    // The person behind the register row: its linked member, else the slot's id when that is itself a member,
    // else the member with the same email. Without one, the family check can't run.
    let regMemberId =
      typeof register.memberId === "string" && register.memberId.trim()
        ? register.memberId.trim()
        : null;

    let memberDoc: unknown = null;
    if (regMemberId) {
      memberDoc = await db.collection("members").findOne({ memberId: regMemberId });
    } else {
      const found = await memberBehindRegister(db, register as Record<string, unknown>, umpireId);
      if (found) { regMemberId = found.memberId; memberDoc = found.doc; }
    }

    if (!regMemberId) {
      warnings.push({
        code: "family_check_skipped",
        severity: "warn",
        message:
          "Official register has no memberId; family conflict checks were skipped (link member or rely on roster + relationship data elsewhere).",
      });
    } else if (!memberDoc) {
      warnings.push({
        code: "family_check_skipped",
        severity: "warn",
        message: `Member ${regMemberId} not found; family conflict checks were skipped.`,
      });
    }

    const primaryClub = resolvePrimaryClubId(register, memberDoc);
    if (primaryClub && (primaryClub === homeClub || primaryClub === awayClub)) {
      blockingIssues.push({
        code: "own_club",
        severity: "block",
        message:
          "Umpire’s primary club matches the home or away team club; assign a different official or record an override with reason.",
      });
    }

    if (regMemberId && rosterUnion.size > 0 && !blockingIssues.some((i) => i.code === "family_on_roster") && await rosterListsAsFamily(db, [...rosterUnion], regMemberId)) {
      blockingIssues.push({
        code: "family_on_roster",
        severity: "block",
        message: "A player on a team roster for this fixture lists this official as immediate family.",
      });
    }

    if (memberDoc) {
      const familyIds = immediateFamilyRelatedMemberIds(memberDoc);
      for (const fid of familyIds) {
        if (rosterUnion.has(fid)) {
          blockingIssues.push({
            code: "family_on_roster",
            severity: "block",
            message:
              "An immediate family member (per member family relationships) appears on a team roster for this fixture.",
          });
          break;
        }
      }
    }

    if (registerIndicatesUnavailable(register as { allocationAvailability?: string; unavailableUntil?: string | null }, now)) {
      blockingIssues.push({
        code: "official_unavailable",
        severity: "block",
        message:
          "Official is marked unavailable (or unavailable-until date is still in the future).",
      });
    } else if (register.allocationAvailability === "limited") {
      warnings.push({
        code: "limited_availability",
        severity: "warn",
        message: "Official is marked as having limited availability.",
      });
    }

    slots.push({ index, umpireId, blockingIssues, warnings });
  }

  return { slots };
}

export function slotHasValidCoiOverride(slot: ProposedUmpireSlot): boolean {
  if (!slot.coiOverride) return false;
  const reason = String(slot.coiOverrideReason ?? "").trim();
  return reason.length >= 15;
}
