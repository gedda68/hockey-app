// Game minute for a live match. Fixtures don't store a running clock, so the minute is counted from the scheduled
// start (breaks between quarters make it approximate). Capped, so a fixture left "live" never shows 400'.

export const LIVE_WINDOW_MS = 3 * 3_600_000;
const MAX_MINUTE = 70;

export function liveMinute(startIso: string, nowMs: number): string {
  const start = new Date(startIso).getTime();
  if (!Number.isFinite(start) || nowMs < start) return "LIVE";
  const m = Math.floor((nowMs - start) / 60_000) + 1;
  return m > MAX_MINUTE ? `${MAX_MINUTE}'+` : `${m}'`;
}

/** Only fixtures that began within the last few hours count as live (a stale "in progress" flag is ignored). */
export function isLiveNow(startIso: string, nowMs: number): boolean {
  const start = new Date(startIso).getTime();
  return Number.isFinite(start) && nowMs >= start - 15 * 60_000 && nowMs - start <= LIVE_WINDOW_MS;
}
