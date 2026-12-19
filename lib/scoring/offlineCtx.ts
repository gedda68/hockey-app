// lib/scoring/offlineCtx.ts — keeps the last match details the scorer loaded, so a reload with no signal still opens the match.
// It lives in sessionStorage (gone when the tab closes), not long-term storage, because it holds player names.
// Pure apart from the storage handed in, so it can be tested.

export interface StorageLike { getItem(k: string): string | null; setItem(k: string, v: string): void; removeItem(k: string): void }

const MAX_AGE_MS = 12 * 60 * 60 * 1000;

export function saveMatchCache(storage: StorageLike | null | undefined, key: string, value: unknown, now = Date.now()): void {
  try { storage?.setItem(`${key}:ctx`, JSON.stringify({ at: now, value })); } catch { /* storage may be full or off */ }
}

/** The saved details, or null when there are none, they are older than 12 hours, or they can't be read. */
export function loadMatchCache<T = unknown>(storage: StorageLike | null | undefined, key: string, now = Date.now()): { value: T; at: number } | null {
  try {
    const raw = storage?.getItem(`${key}:ctx`);
    if (!raw) return null;
    const s = JSON.parse(raw) as { at?: unknown; value?: unknown };
    if (typeof s.at !== "number" || s.value === undefined || now - s.at > MAX_AGE_MS || now < s.at - 60_000) {
      storage?.removeItem(`${key}:ctx`);
      return null;
    }
    return { value: s.value as T, at: s.at };
  } catch { return null; }
}
