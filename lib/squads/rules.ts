// lib/squads/rules.ts — squads with cuts. Pure (no database).
//
// A squad pool is a named group of players that is narrowed in steps.
//   Association (rep): "U16 Girls State squad" starts with any number of players (say 50). Each trial round is a stage that
//   keeps some and cuts the rest. The last stage is the final squad for the tournament: 11 to 18 players, 1 or 2 goalkeepers.
//   Club (training): "Senior training squad" of, say, 40. Each week the selectors pick the Division 1 and Division 2 teams
//   from it. A picked team is a match squad: at most 18, at most 2 goalkeepers, and nobody in two teams in the same week.
// Every size limit below is chosen by whoever sets the squad up (or left open). The hard limits are the hockey ones.
import { isEligibleForAgeGroup } from "@/types/nominations";
import { normaliseGender } from "@/lib/nominations/evaluateEligibility";

export const MAX_TEAM = 18;       // players in a team or tournament squad
export const MAX_KEEPERS = 2;
export const MIN_FINAL = 11;      // a tournament squad needs at least a full side
export const HARD_LIMIT = 500;    // a sanity limit for any pool

export type Purpose = "rep" | "training";
export type StageKind = "pool" | "cut" | "final";
export interface PoolPlayer { memberId: string; name: string; keeper: boolean; dateOfBirth?: string | null; gender?: string | null }
export interface Stage { index: number; name: string; kind: StageKind; maxSize: number | null; memberIds: string[]; confirmedAt?: string }
export interface Pick { pickId: string; teamName: string; teamId?: string; weekOf: string; memberIds: string[]; /** Reserves for the week: on call, not in the team. */ reserveIds?: string[]; /** "draft" is a work in progress; "named" has been checked against the team rules and the players told. Older picks have none and count as named. */ status?: "draft" | "named"; note?: string; at: string }
export interface Pool {
  poolId: string; scopeType: "association" | "club"; scopeId: string; scopeName?: string; name: string; purpose: Purpose; season: number;
  ageGroup?: string; gender?: "male" | "female" | null; tournamentId?: string; status: "active" | "closed";
  players: PoolPlayer[]; stages: Stage[]; picks: Pick[]; createdAt: string; createdBy: string;
}
export type R<T = Pool> = { ok: true; pool: T } | { ok: false; error: string };
const fail = (error: string): { ok: false; error: string } => ({ ok: false, error });

/** A size limit chosen by the user: a whole number from 1 up, or none. */
export function parseMax(v: unknown): { ok: true; value: number | null } | { ok: false; error: string } {
  if (v === null || v === undefined || v === "") return { ok: true, value: null };
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1 || n > HARD_LIMIT) return { ok: false, error: `Enter a whole number from 1 to ${HARD_LIMIT}, or leave it open.` };
  return { ok: true, value: n };
}

export const current = (p: Pool): Stage => p.stages[p.stages.length - 1];
const byId = (p: Pool) => new Map(p.players.map((x) => [x.memberId, x]));
const keepersIn = (p: Pool, ids: string[]) => { const m = byId(p); return ids.filter((id) => m.get(id)?.keeper).length; };

export function newPool(i: { poolId: string; scopeType: "association" | "club"; scopeId: string; scopeName?: string; name: string; purpose: Purpose; season: number; ageGroup?: string; gender?: string | null; tournamentId?: string; maxSize?: unknown; by: string; now: string }): R {
  const name = i.name.trim();
  if (name.length < 3) return fail("Give the squad a name.");
  const max = parseMax(i.maxSize); if (!max.ok) return fail(max.error);
  const g = normaliseGender(i.gender);
  const pool: Pool = {
    poolId: i.poolId, scopeType: i.scopeType, scopeId: i.scopeId, ...(i.scopeName ? { scopeName: i.scopeName } : {}), name: name.slice(0, 120), purpose: i.purpose, season: i.season,
    ...(i.ageGroup ? { ageGroup: i.ageGroup } : {}), gender: g, ...(i.tournamentId ? { tournamentId: i.tournamentId } : {}), status: "active",
    players: [], stages: [{ index: 0, name: i.purpose === "rep" ? "Initial squad" : "Training squad", kind: "pool", maxSize: max.value, memberIds: [] }], picks: [], createdAt: i.now, createdBy: i.by,
  };
  return { ok: true, pool };
}

/** Why this person can't be in the squad (age group, gender), or null. */
export function eligibilityProblem(p: Pool, m: { dateOfBirth?: string | null; gender?: string | null; name?: string }): string | null {
  const who = m.name || "This player";
  if (p.ageGroup) {
    if (!m.dateOfBirth) return `${who} has no date of birth on record, so age group eligibility can't be checked.`;
    if (!isEligibleForAgeGroup(String(m.dateOfBirth), p.ageGroup, p.season)) return `${who} is not eligible for ${p.ageGroup} in ${p.season}.`;
  }
  if (p.gender) { const g = normaliseGender(m.gender); if (g && g !== p.gender) return `${who} doesn't fit this ${p.gender === "female" ? "women's/girls'" : "men's/boys'"} squad.`; }
  return null;
}

const open = (p: Pool): string | null => (p.status === "closed" ? "This squad is closed." : null);

export function addPlayers(p: Pool, add: PoolPlayer[]): R {
  const c = open(p); if (c) return fail(c);
  const st = current(p);
  if (st.confirmedAt) return fail("This stage is confirmed. Start the next stage to change who is in the squad.");
  if (st.kind === "final" && st.memberIds.length + add.length > MAX_TEAM) return fail(`A tournament squad has at most ${MAX_TEAM} players.`);
  const known = byId(p);
  const players = [...p.players];
  const ids = [...st.memberIds];
  for (const a of add) {
    if (!known.has(a.memberId)) { players.push({ ...a, keeper: !!a.keeper }); known.set(a.memberId, a); }
    if (!ids.includes(a.memberId)) ids.push(a.memberId);
  }
  if (st.maxSize !== null && ids.length > st.maxSize) return fail(`This stage is limited to ${st.maxSize} players (that would make ${ids.length}).`);
  return { ok: true, pool: { ...p, players, stages: p.stages.map((s) => (s.index === st.index ? { ...s, memberIds: ids } : s)) } };
}

export function setKeeper(p: Pool, memberId: string, keeper: boolean): R {
  const c = open(p); if (c) return fail(c);
  if (!byId(p).has(memberId)) return fail("That player isn't in this squad.");
  return { ok: true, pool: { ...p, players: p.players.map((x) => (x.memberId === memberId ? { ...x, keeper } : x)) } };
}

/** Takes players out of the current (unconfirmed) stage. They stay on record in the earlier stages they were part of. */
export function cutPlayers(p: Pool, ids: string[]): R {
  const c = open(p); if (c) return fail(c);
  const st = current(p);
  if (st.confirmedAt) return fail("This stage is confirmed. Start the next stage and cut from there.");
  const out = new Set(ids);
  if (!ids.some((id) => st.memberIds.includes(id))) return fail("None of those players are in this stage.");
  return { ok: true, pool: { ...p, stages: p.stages.map((s) => (s.index === st.index ? { ...s, memberIds: s.memberIds.filter((m) => !out.has(m)) } : s)) } };
}

/** Why the current stage can't be confirmed yet, or null. */
export function confirmProblem(p: Pool): string | null {
  const st = current(p);
  const n = st.memberIds.length;
  if (n === 0) return "There is nobody in this stage.";
  if (st.maxSize !== null && n > st.maxSize) return `This stage is limited to ${st.maxSize}. Cut ${n - st.maxSize} more.`;
  if (st.kind === "final") {
    if (n < MIN_FINAL) return `A tournament squad needs at least ${MIN_FINAL} players (you have ${n}).`;
    if (n > MAX_TEAM) return `A tournament squad has at most ${MAX_TEAM} players. Cut ${n - MAX_TEAM} more.`;
    const k = keepersIn(p, st.memberIds);
    if (k < 1) return "Mark at least one goalkeeper.";
    if (k > MAX_KEEPERS) return `A tournament squad has at most ${MAX_KEEPERS} goalkeepers (you have ${k}).`;
  }
  return null;
}

export function confirmStage(p: Pool, now: string): R {
  const c = open(p); if (c) return fail(c);
  const st = current(p);
  if (st.confirmedAt) return fail("This stage is already confirmed.");
  const why = confirmProblem(p); if (why) return fail(why);
  return { ok: true, pool: { ...p, stages: p.stages.map((s) => (s.index === st.index ? { ...s, confirmedAt: now } : s)) } };
}

/** Begins the next round of trials (or the final squad), starting from everyone still in. */
export function startStage(p: Pool, i: { name: string; kind: "cut" | "final"; maxSize?: unknown }): R {
  const c = open(p); if (c) return fail(c);
  if (p.purpose !== "rep") return fail("Training squads don't have cuts. Pick teams from the squad each week instead.");
  const st = current(p);
  if (!st.confirmedAt) return fail("Confirm the current stage first.");
  if (st.kind === "final") return fail("The final squad has been named. There is no stage after it.");
  const max = parseMax(i.maxSize); if (!max.ok) return fail(max.error);
  if (i.kind === "final" && max.value !== null && max.value > MAX_TEAM) return fail(`A tournament squad has at most ${MAX_TEAM} players.`);
  const name = i.name.trim() || (i.kind === "final" ? "Final squad" : `Trial ${p.stages.length}`);
  const stage: Stage = { index: st.index + 1, name: name.slice(0, 80), kind: i.kind, maxSize: i.kind === "final" ? Math.min(max.value ?? MAX_TEAM, MAX_TEAM) : max.value, memberIds: [...st.memberIds] };
  return { ok: true, pool: { ...p, stages: [...p.stages, stage] } };
}

/** Selects a team for a week from the current squad. Picking the same team and week again replaces the earlier pick. */
export function pickTeam(p: Pool, i: { pickId: string; teamName: string; teamId?: string; weekOf: string; memberIds: string[]; maxSize?: unknown; note?: string; now: string }): R {
  const c = open(p); if (c) return fail(c);
  if (p.purpose !== "training") return fail("Teams are picked from training squads. Rep squads are narrowed by stages.");
  const team = i.teamName.trim(); if (!team) return fail("Name the team, for example Division 1.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.weekOf)) return fail("Choose the week.");
  const max = parseMax(i.maxSize); if (!max.ok) return fail(max.error);
  const cap = Math.min(max.value ?? MAX_TEAM, MAX_TEAM);
  const ids = [...new Set(i.memberIds)];
  const st = current(p);
  const stranger = ids.find((id) => !st.memberIds.includes(id)); if (stranger) return fail("Everyone picked must be in the squad.");
  if (ids.length > cap) return fail(`A team can have at most ${cap} players (you've picked ${ids.length}).`);
  const k = keepersIn(p, ids); if (k > MAX_KEEPERS) return fail(`A team can have at most ${MAX_KEEPERS} goalkeepers (you've picked ${k}).`);
  const same = (x: Pick) => x.weekOf === i.weekOf && x.teamName.toLowerCase() === team.toLowerCase();
  const double = p.picks.filter((x) => x.weekOf === i.weekOf && !same(x)).find((x) => x.memberIds.some((id) => ids.includes(id)));
  if (double) { const id = double.memberIds.find((m) => ids.includes(m)) as string; return fail(`${byId(p).get(id)?.name ?? "A player"} is already picked for ${double.teamName} that week.`); }
  const pick: Pick = { pickId: i.pickId, teamName: team.slice(0, 60), ...(i.teamId ? { teamId: i.teamId } : {}), weekOf: i.weekOf, memberIds: ids, ...(i.note ? { note: i.note.slice(0, 300) } : {}), at: i.now };
  return { ok: true, pool: { ...p, picks: [...p.picks.filter((x) => !same(x)), pick] } };
}

export function closePool(p: Pool): R { return { ok: true, pool: { ...p, status: "closed" } }; }

/** Who dropped out at each stage (in an earlier stage, not in this one). */
export function cutAt(p: Pool, stageIndex: number): string[] {
  if (stageIndex <= 0) return [];
  const prev = p.stages[stageIndex - 1].memberIds, now = new Set(p.stages[stageIndex].memberIds);
  return prev.filter((id) => !now.has(id));
}

// ── Drag and drop boards ──────────────────────────────────────────────────────────────────────────────────────

/** Who is in the current stage of a rep squad, after a drag between "still in" and "cut". Only before the stage is confirmed. */
export function setStageMembers(p: Pool, ids: string[]): R {
  const c = open(p); if (c) return fail(c);
  const st = current(p);
  if (st.confirmedAt) return fail("This stage is confirmed. Start the next stage to change who is in the squad.");
  const allowed = new Set(st.index === 0 ? p.players.map((x) => x.memberId) : p.stages[st.index - 1].memberIds);
  const next = [...new Set(ids)];
  if (next.some((id) => !allowed.has(id))) return fail("Only players from the earlier stage can be kept.");
  if (st.maxSize !== null && next.length > st.maxSize) return fail(`This stage is limited to ${st.maxSize} players (that would make ${next.length}).`);
  if (st.kind === "final" && next.length > MAX_TEAM) return fail(`A tournament squad has at most ${MAX_TEAM} players.`);
  return { ok: true, pool: { ...p, stages: p.stages.map((s) => (s.index === st.index ? { ...s, memberIds: next } : s)) } };
}

export interface WeekTeam { teamName: string; teamId?: string; memberIds: string[]; reserveIds?: string[] }

/** Why a team can't be named yet (named teams are a full side: 11 to the cap, with 1 or 2 goalkeepers), or null. */
export function teamProblem(p: Pool, team: { teamName: string; memberIds: string[] }, cap: number = MAX_TEAM): string | null {
  const n = team.memberIds.length, k = keepersIn(p, team.memberIds);
  if (n < MIN_FINAL) return `${team.teamName} needs at least ${MIN_FINAL} players (it has ${n}).`;
  if (n > cap) return `${team.teamName} can have at most ${cap} players (it has ${n}).`;
  if (k < 1) return `${team.teamName} needs a goalkeeper.`;
  if (k > MAX_KEEPERS) return `${team.teamName} can have at most ${MAX_KEEPERS} goalkeepers (it has ${k}).`;
  return null;
}

/**
 * The whole week's teams in one go (what a drag and drop board saves). As a draft any layout that obeys the hard limits is kept;
 * naming also needs every team to be a full side and nobody unavailable. Replaces every earlier pick for that week.
 */
export function saveWeek(p: Pool, i: { weekOf: string; teams: WeekTeam[]; maxTeam?: unknown; maxReserves?: unknown; name: boolean; unavailable?: Set<string>; now: string }): R {
  const c = open(p); if (c) return fail(c);
  if (p.purpose !== "training") return fail("Teams are picked from training squads. Rep squads are narrowed by stages.");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(i.weekOf)) return fail("Choose the week.");
  const cap = parseMax(i.maxTeam); if (!cap.ok) return fail(cap.error);
  const res = parseMax(i.maxReserves); if (!res.ok) return fail(res.error);
  const limit = Math.min(cap.value ?? MAX_TEAM, MAX_TEAM);
  const inSquad = new Set(current(p).memberIds), seen = new Set<string>(), names = new Set<string>(), people = byId(p);
  const picks: Pick[] = [];
  for (const [n, t] of i.teams.entries()) {
    const teamName = t.teamName.trim().slice(0, 60);
    if (!teamName) return fail("Name every team, for example Division 1.");
    if (names.has(teamName.toLowerCase())) return fail(`There are two teams called ${teamName}.`);
    names.add(teamName.toLowerCase());
    const players = [...new Set(t.memberIds)], reserves = [...new Set(t.reserveIds ?? [])];
    for (const id of [...players, ...reserves]) {
      if (!inSquad.has(id)) return fail("Everyone picked must be in the squad.");
      if (seen.has(id)) return fail(`${people.get(id)?.name ?? "A player"} is picked twice that week.`);
      seen.add(id);
      if (i.name && i.unavailable?.has(id)) return fail(`${people.get(id)?.name ?? "A player"} is unavailable that week.`);
    }
    if (players.length > limit) return fail(`${teamName} can have at most ${limit} players (it has ${players.length}).`);
    if (keepersIn(p, players) > MAX_KEEPERS) return fail(`${teamName} can have at most ${MAX_KEEPERS} goalkeepers.`);
    if (res.value !== null && reserves.length > res.value) return fail(`${teamName} can have at most ${res.value} reserves (it has ${reserves.length}).`);
    if (i.name) { const why = teamProblem(p, { teamName, memberIds: players }, limit); if (why) return fail(why); }
    picks.push({ pickId: `pk-${i.weekOf}-${n}`, teamName, ...(t.teamId ? { teamId: t.teamId } : {}), weekOf: i.weekOf, memberIds: players, reserveIds: reserves, status: i.name ? "named" : "draft", at: i.now });
  }
  return { ok: true, pool: { ...p, picks: [...p.picks.filter((x) => x.weekOf !== i.weekOf), ...picks] } };
}
