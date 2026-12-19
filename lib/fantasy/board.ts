// lib/fantasy/board.ts — leaderboard ranking and private-group rules. Pure, so ties and codes are easy to test.
import { randomInt } from "crypto";
import { nicknameProblem } from "@/lib/fan/rules";

export interface BoardRow { fanId: string; nickname: string; points: number; correct: number; exact: number; tipped: number }
export interface RankedRow extends BoardRow { rank: number }

/** Most points first, then most correct tips, then most exact scores. People level on all three share a rank (1, 1, 3). */
export function rankRows(rows: BoardRow[]): RankedRow[] {
  const sorted = [...rows].sort((a, b) => b.points - a.points || b.correct - a.correct || b.exact - a.exact || a.nickname.localeCompare(b.nickname));
  const out: RankedRow[] = [];
  sorted.forEach((r, i) => {
    const prev = out[i - 1];
    const same = prev && prev.points === r.points && prev.correct === r.correct && prev.exact === r.exact;
    out.push({ ...r, rank: same ? prev.rank : i + 1 });
  });
  return out;
}

// No 0/O or 1/I/L, so a code read out loud or copied from a screenshot isn't misread.
const ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export const CODE_LENGTH = 8;
export function newGroupCode(): string {
  let c = "";
  for (let i = 0; i < CODE_LENGTH; i++) c += ALPHABET[randomInt(ALPHABET.length)];
  return c;
}
export const normaliseCode = (v: unknown): string => String(v ?? "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** A private group's name: 3 to 40 characters, and clean by the same rules as nicknames. */
export function groupNameProblem(v: unknown): string | null {
  const n = String(v ?? "").trim();
  if (n.length < 3 || n.length > 40) return "Group name must be 3 to 40 characters.";
  if (!/^[A-Za-z0-9][A-Za-z0-9 _'&.-]*$/.test(n)) return "Use letters, numbers, spaces and simple punctuation only.";
  const asNick = n.replace(/[^A-Za-z0-9]/g, "");
  return asNick.length >= 3 && nicknameProblem(asNick)?.startsWith("Please choose") ? "Please choose a different group name." : null;
}
