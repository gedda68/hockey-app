// lib/competitions/eventKinds.ts
// Facts about match event kinds that more than one part of the app needs. Pure, safe for browser and server.

import type { FixtureMatchEventKind } from "@/types";

/** Events that belong to a team rather than a player: no player is named. */
export const TEAM_EVENT_KINDS: FixtureMatchEventKind[] = ["penalty_corner", "long_corner"];
export const isTeamEvent = (kind: string): boolean => (TEAM_EVENT_KINDS as string[]).includes(kind);

/** Cards that are served for a number of minutes (a red card is for the rest of the match). */
export const CARD_DURATIONS: Record<"green_card" | "yellow_card", { options: number[]; default: number }> = {
  green_card: { options: [1, 2, 3, 5], default: 2 },
  yellow_card: { options: [5, 10, 15], default: 5 },
};
export const hasDuration = (kind: string): kind is "green_card" | "yellow_card" => kind === "green_card" || kind === "yellow_card";
