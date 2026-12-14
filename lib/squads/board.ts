// lib/squads/board.ts — the state behind the drag and drop squad boards. Pure: where each player sits, and what a move does.
//
//   Training board (club):  "pool" (in the squad, not picked) | "away" (unavailable that week) | each team's "players" and "reserves"
//   Rep board (association): "in" (staying in this stage) | "out" (cut)
import type { Pool, Pick } from "@/lib/squads/rules";
import { MAX_KEEPERS, MAX_TEAM, MIN_FINAL, current } from "@/lib/squads/rules";

export interface BoardTeam { name: string; teamId?: string; players: string[]; reserves: string[] }
export interface TrainingBoard { teams: BoardTeam[] }
export type Slot = "pool" | `t${number}:p` | `t${number}:r`;

export const slotId = (team: number, part: "p" | "r"): Slot => `t${team}:${part}`;
export function parseSlot(id: string): { kind: "pool" } | { kind: "team"; team: number; part: "p" | "r" } | null {
  if (id === "pool") return { kind: "pool" };
  const m = /^t(\d+):([pr])$/.exec(id);
  return m ? { kind: "team", team: Number(m[1]), part: m[2] as "p" | "r" } : null;
}

/** Where a player is now. */
export function whereIs(b: TrainingBoard, id: string): Slot {
  for (const [n, t] of b.teams.entries()) { if (t.players.includes(id)) return slotId(n, "p"); if (t.reserves.includes(id)) return slotId(n, "r"); }
  return "pool";
}

/** Moves one player. Unavailable players can't be placed in a team (they can always be sent back to the pool). */
export function moveTo(b: TrainingBoard, id: string, to: string, unavailable: ReadonlySet<string> = new Set()): { ok: true; board: TrainingBoard } | { ok: false; error: string } {
  const target = parseSlot(to);
  if (!target) return { ok: false, error: "That isn't somewhere a player can go." };
  if (target.kind === "team" && !b.teams[target.team]) return { ok: false, error: "That team doesn't exist." };
  if (target.kind === "team" && unavailable.has(id)) return { ok: false, error: "That player is unavailable this week." };
  const teams = b.teams.map((t) => ({ ...t, players: t.players.filter((x) => x !== id), reserves: t.reserves.filter((x) => x !== id) }));
  if (target.kind === "team") teams[target.team] = { ...teams[target.team], [target.part === "p" ? "players" : "reserves"]: [...teams[target.team][target.part === "p" ? "players" : "reserves"], id] };
  return { ok: true, board: { teams } };
}

export const addTeam = (b: TrainingBoard, name: string): TrainingBoard => (name.trim() && !b.teams.some((t) => t.name.toLowerCase() === name.trim().toLowerCase()) ? { teams: [...b.teams, { name: name.trim(), players: [], reserves: [] }] } : b);
/** Removing a team sends its players and reserves back to the pool. */
export const removeTeam = (b: TrainingBoard, index: number): TrainingBoard => ({ teams: b.teams.filter((_, n) => n !== index) });

/** The week's board from what was saved: only people still in the squad, and not now unavailable, stay in a team. */
export function boardFromPicks(pool: Pool, weekOf: string, unavailable: ReadonlySet<string> = new Set()): TrainingBoard {
  const inSquad = new Set(current(pool).memberIds);
  const keep = (ids: string[] | undefined) => (ids ?? []).filter((id) => inSquad.has(id) && !unavailable.has(id));
  const picks = pool.picks.filter((x: Pick) => x.weekOf === weekOf);
  return { teams: picks.map((x) => ({ name: x.teamName, ...(x.teamId ? { teamId: x.teamId } : {}), players: keep(x.memberIds), reserves: keep(x.reserveIds) })) };
}

export type Level = "empty" | "building" | "ready" | "problem";
export interface TeamStatus { level: Level; players: number; keepers: number; reserves: number; notes: string[] }
/** How a team is shaping up: a full side is 11 to 18 with 1 or 2 goalkeepers. */
export function teamStatus(t: BoardTeam, isKeeper: (id: string) => boolean, cap: number = MAX_TEAM): TeamStatus {
  const players = t.players.length, keepers = t.players.filter(isKeeper).length, notes: string[] = [];
  if (players === 0) return { level: "empty", players, keepers, reserves: t.reserves.length, notes: [] };
  if (players < MIN_FINAL) notes.push(`${MIN_FINAL - players} more needed`);
  if (players > cap) notes.push(`${players - cap} too many`);
  if (keepers < 1) notes.push("needs a goalkeeper");
  if (keepers > MAX_KEEPERS) notes.push(`${keepers - MAX_KEEPERS} too many goalkeepers`);
  const level: Level = notes.length === 0 ? "ready" : players > cap || keepers > MAX_KEEPERS ? "problem" : "building";
  return { level, players, keepers, reserves: t.reserves.length, notes };
}

export const toPayload = (b: TrainingBoard) => b.teams.map((t) => ({ teamName: t.name, ...(t.teamId ? { teamId: t.teamId } : {}), memberIds: t.players, reserveIds: t.reserves }));

/** Squad members not in any team or reserve and not unavailable. */
export function poolOf(pool: Pool, b: TrainingBoard, unavailable: ReadonlySet<string> = new Set()): string[] {
  const used = new Set(b.teams.flatMap((t) => [...t.players, ...t.reserves]));
  return current(pool).memberIds.filter((id) => !used.has(id) && !unavailable.has(id));
}
