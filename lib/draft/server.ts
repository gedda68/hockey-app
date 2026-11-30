// lib/draft/server.ts — database side of the player draft: collections, lookups and the placement gate.
import type { Db } from "mongodb";
import { NextResponse } from "next/server";
import { childrenOf, guardianIdsFor } from "@/lib/access/guardians";
import { DEFAULTS, arrivalStatus, cleanSettings, rankEntries, underAge, type Arrival, familyClubs, onTheClock, recordSeasonPlayed, topTwoEligibility, validatePick, type Contract, type DraftPick, type DraftSettings, type Relative } from "@/lib/draft/rules";
import { blockIfKeptApart } from "@/lib/protection/server";
import { notifyMember } from "@/lib/exemptions/notify";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export const SETTINGS = "draft_settings";
export const DRAFTS = "drafts";
export const ENTRIES = "draft_entries";
export const CONTRACTS = "draft_contracts";
export const TRADES = "draft_trades";

export const strip = <T extends Doc>(d: T | null): Omit<T, "_id"> | null => { if (!d) return null; const { _id, ...rest } = d; void _id; return rest; };

export async function settingsFor(db: Db, associationId: string): Promise<DraftSettings> {
  return cleanSettings(await db.collection(SETTINGS).findOne({ associationId }));
}

export async function clubIdsOf(db: Db, associationId: string): Promise<string[]> {
  return (await db.collection("clubs").find({ parentAssociationId: associationId }).project({ id: 1 }).toArray()).map((c) => String(c.id));
}

/** Where this person stands with the draft in this association (see arrivalStatus). */
export async function arrivalFor(db: Db, memberId: string, associationId: string, season: number, startSeason: number): Promise<{ status: Arrival; barUntil?: number }> {
  const [completed, nominated] = await Promise.all([
    db.collection(CONTRACTS).findOne({ memberId, associationId, status: "completed" }),
    db.collection(ENTRIES).findOne({ memberId, associationId, status: { $in: ["entered", "drafted", "declined", "undrafted", "exempt"] } }),
  ]);
  const clubs = await clubIdsOf(db, associationId);
  const rows = clubs.length ? ((await db.collection("teamRosters").find({ clubId: { $in: clubs }, "teams.players.memberId": memberId }).project({ season: 1 }).toArray()) as Doc[]) : [];
  const seasons = rows.map((r) => Number(r.season)).filter((n) => Number.isFinite(n));
  return arrivalStatus({ firstSeason: seasons.length ? Math.min(...seasons) : null, startSeason, season, everNominated: Boolean(nominated), completedContract: Boolean(completed) });
}

/** The clubs where this person's parents, children or siblings are members. */
export async function relativeClubs(db: Db, member: Doc): Promise<string[]> {
  const out: Relative[] = [];
  const parents = await guardianIdsFor(db, member);
  const lookup = async (ids: string[], relation: Relative["relation"]) => {
    if (!ids.length) return;
    const rows = (await db.collection("members").find({ memberId: { $in: ids } }).project({ memberId: 1, "membership.clubId": 1 }).toArray()) as Doc[];
    for (const r of rows) out.push({ memberId: String(r.memberId), relation, clubId: r.membership?.clubId ? String(r.membership.clubId) : null, playsTopTwo: false });
  };
  await lookup(parents, "parent");
  const kids = (await childrenOf(db, String(member.memberId))).map((k: Doc) => String(k.memberId));
  await lookup(kids, "child");
  const sibs = new Set<string>();
  for (const p of parents) for (const k of await childrenOf(db, p)) if (String(k.memberId) !== String(member.memberId)) sibs.add(String(k.memberId));
  await lookup([...sibs], "sibling");
  return familyClubs(out);
}

export async function activeContract(db: Db, memberId: string, associationId: string): Promise<Contract | null> {
  return (await db.collection(CONTRACTS).findOne({ memberId, associationId, status: "active" })) as unknown as Contract | null;
}

/** The player's entry for this season's draft, if any. */
export async function entryFor(db: Db, memberId: string, associationId: string, season: string): Promise<Doc | null> {
  return (await db.collection(ENTRIES).findOne({ memberId, associationId, season, status: { $in: ["entered", "drafted", "declined"] } })) as Doc | null;
}

/**
 * A 409 when this player may not be placed in this team's division for the club, else null. `team` is a `teams` document.
 * Association settings decide whether the draft is on at all and how many divisions it covers.
 */
export async function blockIfUndrafted(db: Db, memberId: string, team: Doc, now: Date = new Date()): Promise<NextResponse | null> {
  if (!team?.seasonCompetitionId || !team.competitionDivisionId || !team.clubId) return null;
  const sc = (await db.collection("season_competitions").findOne({ seasonCompetitionId: team.seasonCompetitionId })) as Doc | null;
  const associationId = sc?.owningAssociationId ? String(sc.owningAssociationId) : "";
  if (!associationId) return null;
  const settings = await settingsFor(db, associationId);
  if (!settings.enabled) return null;
  const divisions = ((sc!.divisions ?? []) as Doc[]).map((d) => String(d.divisionId));
  const tier = divisions.indexOf(String(team.competitionDivisionId)) + 1;
  if (!tier || tier > settings.tiersCovered) return null;
  const season = String(sc!.season ?? "");
  const clubId = String(team.clubId);
  const member = (await db.collection("members").findOne({ memberId })) as Doc | null;
  if (!member) return null;
  const [contract, entry, arrival, family, exemption] = await Promise.all([
    activeContract(db, memberId, associationId),
    entryFor(db, memberId, associationId, season),
    arrivalFor(db, memberId, associationId, Number(season), settings.startSeason),
    relativeClubs(db, member),
    db.collection(ENTRIES).findOne({ memberId, associationId, season, "exemption.status": "approved" }) as Promise<Doc | null>,
  ]);
  const v = topTwoEligibility({
    tier, tiersCovered: settings.tiersCovered, clubId, arrival: arrival.status, barUntil: arrival.barUntil ?? null, underFifteen: underAge(member.personalInfo?.dateOfBirth, Number(season)),
    activeContractClubId: contract?.clubId ?? null,
    draftedClubId: entry?.status === "drafted" ? String(entry.clubId) : null,
    enteredDraft: entry?.status === "entered",
    declinedThisSeason: entry?.status === "declined",
    familyClubIds: family,
    exemptClubIds: exemption?.exemption ? (exemption.exemption.clubId ? [String(exemption.exemption.clubId)] : "any") : [],
  });
  void now;
  return v.ok ? null : NextResponse.json({ error: v.reason, code: `DRAFT_${v.code}` }, { status: 409 });
}

/** Many players at once (match-day lineups): the first who may not be placed, as a 409 naming only their member id. */
export async function blockAnyUndrafted(db: Db, memberIds: string[], team: Doc): Promise<NextResponse | null> {
  const blocked: string[] = [];
  let first: NextResponse | null = null;
  for (const id of [...new Set(memberIds)]) {
    const r = await blockIfUndrafted(db, id, team);
    if (r) { blocked.push(id); first ??= r; }
  }
  if (!first) return null;
  const body = (await first.json()) as { error: string; code: string };
  return NextResponse.json({ error: `${body.error} (${blocked.length} player${blocked.length === 1 ? "" : "s"})`, code: body.code, memberIds: blocked }, { status: 409 });
}

// ── Actions shared by the association, club and member routes ───────────────────────────────────────────────────────


export const newId = (p: string) => `${p}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
export const nowIso = () => new Date().toISOString();

export async function audit(user: { userId?: string; email?: string } | null, action: string, resourceId: string, summary: string, after?: unknown, associationId?: string) {
  try { await logPlatformAudit({ userId: user?.userId ?? "unknown", userEmail: user?.email ?? "", category: "draft", action, resourceType: "draft", resourceId, summary, after, ...(associationId ? { associationId } : {}) } as never); } catch { /* the change stands even if logging fails */ }
}

/** Tell the player and their parents or guardians. */
export async function tellPlayer(db: Db, memberId: string, title: string, message: string, link = "/member/draft") {
  const m = (await db.collection("members").findOne({ memberId })) as Doc | null;
  const ids = [memberId, ...(m ? await guardianIdsFor(db, m) : [])];
  for (const id of [...new Set(ids)]) await notifyMember(db, id, { key: `draft-${Date.now()}`, title, message, link, type: "draft" });
}

async function clubMemberIds(db: Db, clubId: string, seasons: string[]): Promise<string[]> {
  const rows = (await db.collection("teamRosters").find({ clubId, season: { $in: seasons } }).project({ teams: 1 }).toArray()) as Doc[];
  return rows.flatMap((r) => ((r.teams ?? []) as Doc[]).flatMap((t) => ((t.players ?? []) as Doc[]).map((p) => String(p.memberId ?? p.playerId ?? p.id ?? "")))).filter(Boolean);
}

/** Record that a club has the player: the entry, the contract and the notice. Used by picks and accepted late offers. */
export async function signPlayer(db: Db, draft: Doc, entry: Doc, clubId: string, settings: DraftSettings, how: { pickNo?: number; by: string }): Promise<Contract> {
  const at = nowIso();
  const contract: Contract = { contractId: newId("dc"), memberId: String(entry.memberId), clubId, associationId: String(draft.associationId), draftId: String(draft.draftId), seasonsRequired: settings.contractSeasons, seasonsPlayed: [], status: "active", startedSeason: String(draft.nextSeason) };
  await db.collection(CONTRACTS).insertOne({ ...contract, createdAt: at });
  await db.collection(ENTRIES).updateOne({ entryId: entry.entryId }, { $set: { status: "drafted", clubId, pickNo: how.pickNo ?? null, draftedAt: at, offer: null }, $unset: { passedBy: "" } });
  const club = (await db.collection("clubs").findOne({ id: clubId })) as Doc | null;
  await tellPlayer(db, String(entry.memberId), "You've been drafted", `${club?.name ?? "A club"} has drafted you. You can accept the pick or decline within ${settings.declineDays} days.`);
  return contract;
}

/** A club (or the association for it) takes the player on the clock. Returns an error text, or null when it worked. */
export async function makePick(db: Db, draft: Doc, settings: DraftSettings, pickNo: number, clubId: string, memberId: string, by: string): Promise<string | { error: string; status: number } | null> {
  if (draft.status !== "live") return { error: "The draft isn't running", status: 409 };
  const picks = (draft.picks ?? []) as DraftPick[];
  const bad = validatePick(picks, pickNo, clubId, settings.maxPicksPerClub);
  if (bad) return { error: bad, status: 409 };
  const entry = (await db.collection(ENTRIES).findOne({ draftId: draft.draftId, memberId, status: "entered" })) as Doc | null;
  if (!entry) return { error: "That player isn't in the pool", status: 404 };
  const mates = await clubMemberIds(db, clubId, [String(draft.season), String(draft.nextSeason)]);
  const kept = await blockIfKeptApart(db, [memberId, ...mates], { place: "draft_pick", resourceId: `${draft.draftId}:${pickNo}`, userId: by });
  if (kept) return { error: ((await kept.json()) as { error: string }).error, status: 409 };
  const at = nowIso();
  const next = picks.map((p) => (p.pickNo === pickNo ? { ...p, memberId, madeAt: at, passed: false } : p));
  const done = !onTheClock(next);
  await db.collection(DRAFTS).updateOne({ draftId: draft.draftId }, { $set: { picks: next, updatedAt: at, clockStartedAt: at, ...(done ? { status: "complete", completedAt: at } : {}) } });
  await signPlayer(db, draft, entry, clubId, settings, { pickNo, by });
  if (done) await db.collection(ENTRIES).updateMany({ draftId: draft.draftId, status: "entered", late: { $ne: true } }, { $set: { status: "undrafted" } });
  return null;
}

export const defaultClockSeconds = DEFAULTS.pickClockSeconds;

/**
 * A contracted player named in a match-day lineup for their own club counts that season towards the contract.
 * Seasons away from the association add nothing, so the three seasons are always seasons played for the club.
 */
export async function noteSeasonPlayed(db: Db, memberIds: string[], clubId: string, season: string): Promise<void> {
  if (!season || !memberIds.length) return;
  const rows = (await db.collection(CONTRACTS).find({ memberId: { $in: memberIds }, clubId, status: "active" }).toArray()) as unknown as Contract[];
  for (const c of rows) {
    const next = recordSeasonPlayed(c, season);
    if (next.seasonsPlayed.length !== c.seasonsPlayed.length || next.status !== c.status) {
      await db.collection(CONTRACTS).updateOne({ contractId: c.contractId }, { $set: { seasonsPlayed: next.seasonsPlayed, status: next.status, ...(next.status === "completed" ? { completedAt: nowIso() } : {}) } });
    }
  }
}

/** Re-rank everyone in a draft 1 to N within the division they nominated for. */
export async function rerankDraft(db: Db, draftId: string): Promise<void> {
  const rows = (await db.collection(ENTRIES).find({ draftId, status: { $in: ["entered", "drafted", "declined", "undrafted"] } }).toArray()) as Doc[];
  const ranked = rankEntries(rows.map((r) => ({ memberId: String(r.memberId), score: typeof r.score === "number" ? r.score : null, enteredAt: String(r.enteredAt), tier: Number(r.tier ?? 1) })));
  for (const r of ranked) await db.collection(ENTRIES).updateOne({ draftId, memberId: r.memberId }, { $set: { rank: r.rank } });
}

/** The division a player nominated last time, for released players coming back. */
export async function lastTier(db: Db, memberId: string, associationId: string): Promise<number> {
  const e = (await db.collection(ENTRIES).findOne({ memberId, associationId, tier: { $exists: true } })) as Doc | null;
  return Number(e?.tier ?? 1);
}
