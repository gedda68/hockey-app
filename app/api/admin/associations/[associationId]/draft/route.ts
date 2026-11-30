// /api/admin/associations/[associationId]/draft
//   GET   settings, the drafts (newest first), and for the chosen draft: the pool (ranked), order and picks, trades, exemption
//         requests, contracts. ?ladder=1 also proposes the order from last season's ladders.
//   POST  { action: "settings", ...settings }                               switch the draft on and set its rules
//         { action: "create", season, seasonEnd, nextSeasonStart }          set up this cycle's draft and its window
//         { action: "order", draftId, worstFirst?: string[] }               draw the order (weighted lottery for the bottom clubs)
//         { action: "score", draftId, entryId, skill, history, other }      a panel member scores a player
//         { action: "exempt", entryId, decision, clubId? }                  decide a hardship request
//         { action: "start" | "complete", draftId }                          run the draft (from the draft date)
//         { action: "pick", draftId, pickNo, memberId } | { action: "pass", draftId, pickNo }
//         { action: "trade", tradeId, decision: "approved"|"rejected" }
//         { action: "offer", draftId, entryId }                              offer a late arrival to the next club in turn
//         { action: "release", contractId, reason? }                         release a contract; the player re-enters the next draft
//         { action: "add", draftId, memberId }                               enter a player on their behalf
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { dbName } from "@/lib/dbName";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import clientPromise from "@/lib/mongodb";
import { requireAnyPermission, requireResourceAccess } from "@/lib/auth/middleware";
import { computeSeasonCompetitionStandings } from "@/lib/competitions/standings";
import { CONTRACTS, DRAFTS, ENTRIES, SETTINGS, TRADES, audit, clubIdsOf, makePick, newId, nowIso, settingsFor, strip, tellPlayer } from "@/lib/draft/server";
import { applyTrade, buildOrder, buildPicks, cleanScore, cleanSettings, nextOffer, onTheClock, panelScore, rankEntries, releaseContract, validateTrade, windowFor, windowState, worstFirstClubs, type Contract, type DraftPick, type Trade } from "@/lib/draft/rules";
import type { Db } from "mongodb";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
type Params = { params: Promise<{ associationId: string }> };

async function guard(request: NextRequest, associationId: string) {
  const auth = await requireAnyPermission(request, ["competitions.manage", "competitions.fixtures", "team.edit"]);
  if (auth.response) return { response: auth.response } as const;
  const scope = await requireResourceAccess(request, "association", associationId);
  if (scope.response) return { response: scope.response } as const;
  const db = (await clientPromise).db(dbName());
  return { db, user: auth.user } as const;
}

const display = (m: Doc | undefined) => `${m?.personalInfo?.preferredName || m?.personalInfo?.firstName || ""} ${m?.personalInfo?.lastName ?? ""}`.trim() || "Unknown";

/** Clubs worst-first from the ladders of the previous season's competitions, counting only the divisions the draft covers. */
async function proposeWorstFirst(db: Db, associationId: string, season: string, tiers: number, onlyIds?: string[]): Promise<string[]> {
  const comps = (await db.collection("season_competitions").find({ owningAssociationId: associationId, season }).toArray()) as Doc[];
  const rows: { clubId: string; tier: number; pos: number }[] = [];
  for (const sc of comps) {
    if (onlyIds?.length && !onlyIds.includes(String(sc.seasonCompetitionId))) continue;
    const divisions = ((sc.divisions ?? []) as Doc[]).map((d) => String(d.divisionId));
    const ladder = await computeSeasonCompetitionStandings({ db, seasonCompetitionId: String(sc.seasonCompetitionId), ladderRules: sc.ladderRules ?? null, requiresResultApproval: Boolean(sc.resultApprovalRequired), publishedOnly: false });
    const teams = (await db.collection("teams").find({ seasonCompetitionId: sc.seasonCompetitionId }).project({ teamId: 1, clubId: 1, competitionDivisionId: 1 }).toArray()) as Doc[];
    const byTeam = new Map(teams.map((t) => [String(t.teamId), t]));
    const seen: Record<string, number> = {};
    for (const r of ladder) {
      const t = byTeam.get(String(r.teamId));
      const tier = t ? divisions.indexOf(String(t.competitionDivisionId)) + 1 : 0;
      if (!t || !t.clubId || !tier || tier > tiers) continue;
      seen[String(t.competitionDivisionId)] = (seen[String(t.competitionDivisionId)] ?? 0) + 1;
      rows.push({ clubId: String(t.clubId), tier, pos: seen[String(t.competitionDivisionId)] });
    }
  }
  return worstFirstClubs(rows);
}

async function view(db: Db, associationId: string, draftId?: string) {
  const settings = await settingsFor(db, associationId);
  const drafts = (await db.collection(DRAFTS).find({ associationId }).sort({ season: -1 }).limit(10).toArray()) as Doc[];
  const draft = drafts.find((d) => d.draftId === draftId) ?? drafts[0] ?? null;
  const clubs = (await db.collection("clubs").find({ parentAssociationId: associationId }).project({ id: 1, name: 1 }).toArray()) as Doc[];
  const clubName = Object.fromEntries(clubs.map((c) => [String(c.id), String(c.name ?? c.id)]));
  let entries: Doc[] = [], trades: Doc[] = [];
  if (draft) {
    const rows = (await db.collection(ENTRIES).find({ draftId: draft.draftId }).toArray()) as Doc[];
    const members = new Map(((await db.collection("members").find({ memberId: { $in: rows.map((r) => r.memberId) } }).project({ memberId: 1, personalInfo: 1 }).toArray()) as Doc[]).map((m) => [String(m.memberId), m]));
    entries = rankEntries(rows.map((r) => ({ ...strip(r)!, score: typeof r.score === "number" ? r.score : null, memberId: String(r.memberId), enteredAt: String(r.enteredAt) }))).map((e) => ({ ...e, name: display(members.get(e.memberId)), clubName: (e as Doc).clubId ? clubName[String((e as Doc).clubId)] : undefined, scorers: ((e as Doc).scores ?? []).length }));
    trades = ((await db.collection(TRADES).find({ draftId: draft.draftId }).sort({ createdAt: -1 }).toArray()) as Doc[]).map((t) => strip(t)!);
  }
  const contracts = ((await db.collection(CONTRACTS).find({ associationId, status: "active" }).sort({ startedSeason: -1 }).limit(300).toArray()) as Doc[]);
  const cm = new Map(((await db.collection("members").find({ memberId: { $in: contracts.map((c) => c.memberId) } }).project({ memberId: 1, personalInfo: 1 }).toArray()) as Doc[]).map((m) => [String(m.memberId), m]));
  return {
    settings, clubs: clubs.map((c) => ({ id: String(c.id), name: String(c.name ?? c.id) })), drafts: drafts.map((d) => strip(d)),
    draft: draft ? { ...strip(draft), windowState: draft.window ? windowState(new Date(), draft.window) : null, onTheClock: onTheClock((draft.picks ?? []) as DraftPick[]) } : null,
    entries, trades,
    contracts: contracts.map((c) => ({ ...strip(c), name: display(cm.get(String(c.memberId))), clubName: clubName[String(c.clubId)] })),
  };
}

export async function GET(request: NextRequest, { params }: Params) {
  const { associationId } = await params;
  const denied = await areaGuard("competitions", "GET");
  if (denied) return denied;
  const g = await guard(request, associationId);
  if ("response" in g) return g.response;
  const url = new URL(request.url);
  const out = await view(g.db, associationId, url.searchParams.get("draftId") ?? undefined);
  const proposed = url.searchParams.get("ladder") && out.draft ? await proposeWorstFirst(g.db, associationId, String((out.draft as Doc).season), out.settings.tiersCovered) : undefined;
  return NextResponse.json({ ...out, ...(proposed ? { proposedWorstFirst: proposed } : {}) });
}

async function loadDraft(db: Db, associationId: string, draftId: unknown): Promise<Doc | null> {
  return typeof draftId === "string" ? ((await db.collection(DRAFTS).findOne({ draftId, associationId })) as Doc | null) : null;
}

async function rerank(db: Db, draftId: string) {
  const rows = (await db.collection(ENTRIES).find({ draftId, status: { $in: ["entered", "drafted", "declined", "undrafted"] } }).toArray()) as Doc[];
  const ranked = rankEntries(rows.map((r) => ({ memberId: String(r.memberId), score: typeof r.score === "number" ? r.score : null, enteredAt: String(r.enteredAt) })));
  for (const r of ranked) await db.collection(ENTRIES).updateOne({ draftId, memberId: r.memberId }, { $set: { rank: r.rank } });
}

async function POST_handler(request: NextRequest, { params }: Params) {
  const { associationId } = await params;
  const denied = await areaGuard("competitions", "POST");
  if (denied) return denied;
  const g = await guard(request, associationId);
  if ("response" in g) return g.response;
  const { db, user } = g;
  const b = (await request.json().catch(() => ({}))) as Record<string, unknown>;
  const settings = await settingsFor(db, associationId);
  const at = nowIso();
  const bad = (error: string, status = 400) => NextResponse.json({ error }, { status });

  switch (b.action) {
    case "settings": {
      const next = cleanSettings(b);
      await db.collection(SETTINGS).updateOne({ associationId }, { $set: { ...next, associationId, updatedAt: at, updatedBy: user.userId } }, { upsert: true });
      await audit(user, "settings", associationId, next.enabled ? "Player draft switched on" : "Player draft switched off", next, associationId);
      return NextResponse.json({ settings: next });
    }
    case "create": {
      if (!settings.enabled) return bad("Switch the draft on first");
      const season = String(b.season ?? ""), seasonEnd = String(b.seasonEnd ?? ""), nextSeasonStart = String(b.nextSeasonStart ?? "");
      if (!/^\d{4}$/.test(season)) return bad("Give the season that is ending, for example 2026");
      if (await db.collection(DRAFTS).findOne({ associationId, season })) return bad("There is already a draft for that season", 409);
      const w = windowFor(seasonEnd, nextSeasonStart, settings.closesWeeksBeforeSeason);
      if (!w.window) return bad(w.problem ?? "Check the dates");
      const draft = { draftId: newId("dr"), associationId, season, nextSeason: String(Number(season) + 1), seasonEnd, nextSeasonStart, window: w.window, status: "collecting", order: [], picks: [], lottery: null, settings, createdAt: at, updatedAt: at, createdBy: user.userId };
      await db.collection(DRAFTS).insertOne({ ...draft });
      // Released players come back into this draft.
      const back = (await db.collection(CONTRACTS).find({ associationId, status: "released", needsReentry: true }).toArray()) as Doc[];
      for (const c of back) {
        await db.collection(ENTRIES).insertOne({ entryId: newId("de"), draftId: draft.draftId, associationId, season, memberId: c.memberId, status: "entered", source: "release", enteredAt: at, enteredBy: user.userId, scores: [], score: null, rank: null });
        await db.collection(CONTRACTS).updateOne({ contractId: c.contractId }, { $set: { needsReentry: false } });
      }
      await audit(user, "create", draft.draftId, `Draft set up for ${season}`, { window: w.window }, associationId);
      return NextResponse.json({ draftId: draft.draftId, window: w.window, reentered: back.length }, { status: 201 });
    }
    case "order": {
      const draft = await loadDraft(db, associationId, b.draftId);
      if (!draft) return bad("Draft not found", 404);
      if (draft.status === "live" || draft.status === "complete") return bad("The order is locked once the draft has started", 409);
      const worst = Array.isArray(b.worstFirst) && b.worstFirst.length ? (b.worstFirst as unknown[]).map(String) : await proposeWorstFirst(db, associationId, String(draft.season), settings.tiersCovered);
      const known = new Set(await clubIdsOf(db, associationId));
      const clubs = worst.filter((c) => known.has(c));
      if (clubs.length < 2) return bad("The order needs at least two clubs. Set it by hand if last season has no ladder.");
      const seed = randomInt(1, 2 ** 31 - 1);
      const r = buildOrder(clubs, settings, seed);
      const picks = buildPicks(r.order, settings.rounds);
      await db.collection(DRAFTS).updateOne({ draftId: draft.draftId }, { $set: { worstFirst: clubs, order: r.order, lottery: r.lottery, picks, status: "ordered", settings, updatedAt: at } });
      await audit(user, "order", draft.draftId, "Draft order drawn", { seed, order: r.order, manual: Array.isArray(b.worstFirst) }, associationId);
      return NextResponse.json({ order: r.order, lottery: r.lottery });
    }
    case "add": {
      const draft = await loadDraft(db, associationId, b.draftId);
      if (!draft) return bad("Draft not found", 404);
      const memberId = String(b.memberId ?? "");
      if (!(await db.collection("members").findOne({ memberId }))) return bad("Member not found", 404);
      if (await db.collection(ENTRIES).findOne({ draftId: draft.draftId, memberId, status: { $in: ["entered", "drafted"] } })) return bad("Already entered", 409);
      const late = windowState(new Date(), draft.window) === "closed";
      await db.collection(ENTRIES).insertOne({ entryId: newId("de"), draftId: draft.draftId, associationId, season: draft.season, memberId, status: "entered", source: "admin", late, enteredAt: at, enteredBy: user.userId, scores: [], score: null, rank: null });
      return NextResponse.json({ ok: true, late }, { status: 201 });
    }
    case "score": {
      const draft = await loadDraft(db, associationId, b.draftId);
      const entry = (await db.collection(ENTRIES).findOne({ entryId: String(b.entryId ?? ""), draftId: String(b.draftId ?? "") })) as Doc | null;
      if (!draft || !entry) return bad("Entry not found", 404);
      if (draft.status === "complete") return bad("The draft is complete", 409);
      const s = cleanScore(b);
      const me = { scorerId: String(user.userId), ...s, scorerClubIds: user.clubId ? [String(user.clubId)] : [] };
      const scores = [...((entry.scores ?? []) as Doc[]).filter((x) => x.scorerId !== me.scorerId), me];
      const playerClubs = [entry.lastClubId, entry.clubId].filter(Boolean).map(String);
      const member = (await db.collection("members").findOne({ memberId: entry.memberId }, { projection: { "membership.clubId": 1 } })) as Doc | null;
      if (member?.membership?.clubId) playerClubs.push(String(member.membership.clubId));
      const total = panelScore(scores as never, playerClubs);
      await db.collection(ENTRIES).updateOne({ entryId: entry.entryId }, { $set: { scores, score: total } });
      await rerank(db, String(draft.draftId));
      return NextResponse.json({ score: total, scorers: scores.length });
    }
    case "exempt": {
      const entry = (await db.collection(ENTRIES).findOne({ entryId: String(b.entryId ?? ""), associationId })) as Doc | null;
      if (!entry?.exemption) return bad("No exemption request on that entry", 404);
      const decision = b.decision === "approved" ? "approved" : b.decision === "rejected" ? "rejected" : null;
      if (!decision) return bad("Approve or reject");
      const clubId = typeof b.clubId === "string" && b.clubId ? b.clubId : undefined;
      await db.collection(ENTRIES).updateOne({ entryId: entry.entryId }, { $set: { "exemption.status": decision, "exemption.decidedBy": user.userId, "exemption.decidedAt": at, ...(clubId ? { "exemption.clubId": clubId } : {}) }, ...(decision === "approved" ? {} : {}) });
      if (decision === "approved") await db.collection(ENTRIES).updateOne({ entryId: entry.entryId }, { $set: { status: "exempt" } });
      await tellPlayer(db, String(entry.memberId), decision === "approved" ? "Draft exemption approved" : "Draft exemption not approved", decision === "approved" ? "You don't need to be drafted for the club named by the association." : "Your exemption request was not approved. You stay in the draft pool.");
      await audit(user, "exempt", entry.entryId, `Hardship exemption ${decision}`, { clubId }, associationId);
      return NextResponse.json({ ok: true });
    }
    case "start": {
      const draft = await loadDraft(db, associationId, b.draftId);
      if (!draft) return bad("Draft not found", 404);
      if (draft.status !== "ordered") return bad("Draw the order first", 409);
      if (new Date().toISOString().slice(0, 10) < String(draft.window.draftDate)) return bad(`The draft is held on ${draft.window.draftDate}`, 409);
      await db.collection(DRAFTS).updateOne({ draftId: draft.draftId }, { $set: { status: "live", startedAt: at, clockStartedAt: at, updatedAt: at } });
      await audit(user, "start", draft.draftId, "Draft started", undefined, associationId);
      return NextResponse.json({ ok: true });
    }
    case "pick": {
      const draft = await loadDraft(db, associationId, b.draftId);
      if (!draft) return bad("Draft not found", 404);
      const pickNo = Number(b.pickNo);
      const pk = ((draft.picks ?? []) as DraftPick[]).find((p) => p.pickNo === pickNo);
      if (!pk) return bad("No such pick", 404);
      const r = await makePick(db, draft, settings, pickNo, pk.ownerClubId, String(b.memberId ?? ""), String(user.userId));
      if (r) return typeof r === "string" ? bad(r) : bad(r.error, r.status);
      await audit(user, "pick", draft.draftId, `Pick ${pickNo} made for the club`, { pickNo, memberId: b.memberId }, associationId);
      return NextResponse.json({ ok: true });
    }
    case "pass": {
      const draft = await loadDraft(db, associationId, b.draftId);
      if (!draft || draft.status !== "live") return bad("The draft isn't running", 409);
      const clock = onTheClock(draft.picks ?? []);
      if (!clock || clock.pickNo !== Number(b.pickNo)) return bad("That pick isn't on the clock", 409);
      const picks = (draft.picks as DraftPick[]).map((p) => (p.pickNo === clock.pickNo ? { ...p, passed: true } : p));
      await db.collection(DRAFTS).updateOne({ draftId: draft.draftId }, { $set: { picks, clockStartedAt: at, updatedAt: at } });
      return NextResponse.json({ ok: true });
    }
    case "complete": {
      const draft = await loadDraft(db, associationId, b.draftId);
      if (!draft || draft.status !== "live") return bad("The draft isn't running", 409);
      await db.collection(DRAFTS).updateOne({ draftId: draft.draftId }, { $set: { status: "complete", completedAt: at, updatedAt: at } });
      await db.collection(ENTRIES).updateMany({ draftId: draft.draftId, status: "entered", late: { $ne: true } }, { $set: { status: "undrafted" } });
      await audit(user, "complete", draft.draftId, "Draft completed", undefined, associationId);
      return NextResponse.json({ ok: true });
    }
    case "trade": {
      const t = (await db.collection(TRADES).findOne({ tradeId: String(b.tradeId ?? ""), associationId })) as Doc | null;
      if (!t || t.status !== "accepted") return bad("Only a trade both clubs have agreed to can be decided", 409);
      const draft = await loadDraft(db, associationId, t.draftId);
      if (!draft) return bad("Draft not found", 404);
      if (b.decision === "rejected") {
        await db.collection(TRADES).updateOne({ tradeId: t.tradeId }, { $set: { status: "rejected", decidedBy: user.userId, decidedAt: at } });
        return NextResponse.json({ ok: true });
      }
      const stage = draft.status === "live" ? "live" : draft.status === "complete" ? "complete" : "before";
      const err = validateTrade(t as Trade, (draft.picks ?? []) as DraftPick[], stage);
      if (err) return bad(err, 409);
      await db.collection(DRAFTS).updateOne({ draftId: draft.draftId }, { $set: { picks: applyTrade(draft.picks as DraftPick[], t as Trade), updatedAt: at } });
      await db.collection(TRADES).updateOne({ tradeId: t.tradeId }, { $set: { status: "approved", decidedBy: user.userId, decidedAt: at } });
      await audit(user, "trade", t.tradeId, "Pick trade approved", { from: t.fromClubId, to: t.toClubId, fromGives: t.fromGives, toGives: t.toGives }, associationId);
      return NextResponse.json({ ok: true });
    }
    case "offer": {
      const draft = await loadDraft(db, associationId, b.draftId);
      const entry = (await db.collection(ENTRIES).findOne({ entryId: String(b.entryId ?? ""), draftId: String(b.draftId ?? ""), status: "entered", late: true })) as Doc | null;
      if (!draft || !entry) return bad("That late entry wasn't found", 404);
      if (!["ordered", "live", "complete"].includes(String(draft.status))) return bad("Draw the order first", 409);
      const club = nextOffer((draft.order ?? []) as string[], Number(draft.supplementaryCursor ?? 0), (entry.passedBy ?? []) as string[]);
      if (!club) { await db.collection(ENTRIES).updateOne({ entryId: entry.entryId }, { $set: { status: "undrafted", offer: null } }); return NextResponse.json({ offeredTo: null, note: "Every club passed. The player waits for the next draft." }); }
      await db.collection(ENTRIES).updateOne({ entryId: entry.entryId }, { $set: { offer: { clubId: club, at } } });
      return NextResponse.json({ offeredTo: club });
    }
    case "release": {
      const c = (await db.collection(CONTRACTS).findOne({ contractId: String(b.contractId ?? ""), associationId })) as Doc | null;
      if (!c) return bad("Contract not found", 404);
      const r = releaseContract(c as unknown as Contract);
      if (!r.reenters) return bad("Only an active contract can be released", 409);
      await db.collection(CONTRACTS).updateOne({ contractId: c.contractId }, { $set: { status: "released", releasedAt: at, releasedBy: user.userId, releaseReason: typeof b.reason === "string" ? b.reason.slice(0, 300) : "", needsReentry: true } });
      await tellPlayer(db, String(c.memberId), "Contract released", "Your club has released you. You'll go back into the next draft.");
      await audit(user, "release", c.contractId, "Contract released", undefined, associationId);
      return NextResponse.json({ ok: true });
    }
    default:
      return bad("Unknown action");
  }
}

export const POST = auditedRoute(POST_handler);
