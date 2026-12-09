// lib/cache/ttlCache.ts — a small in-memory cache with an expiry, for data that is read on every page view and
// changes rarely. Works per server instance. Concurrent requests for the same key share one load. If a reload fails,
// the last good value keeps being served rather than an error.

export interface Loaded<T> { value: T; /** How long to keep it. 0 (or less) means don't keep it. */ ttlMs: number }

export class TtlCache<T> {
  private store = new Map<string, { value: T; expires: number }>();
  private inflight = new Map<string, Promise<T>>();
  constructor(private opts: { maxEntries: number; now?: () => number }) {}
  private now() { return (this.opts.now ?? Date.now)(); }

  async get(key: string, load: () => Promise<Loaded<T>>): Promise<T> {
    const hit = this.store.get(key);
    if (hit && hit.expires > this.now()) return hit.value;
    const running = this.inflight.get(key);
    if (running) return running;
    const p = (async () => {
      try {
        const { value, ttlMs } = await load();
        if (ttlMs > 0) {
          this.store.delete(key);
          this.store.set(key, { value, expires: this.now() + ttlMs });
          while (this.store.size > this.opts.maxEntries) this.store.delete(this.store.keys().next().value as string);
        }
        return value;
      } catch (e) {
        if (hit) return hit.value; // stale beats broken
        throw e;
      } finally { this.inflight.delete(key); }
    })();
    this.inflight.set(key, p);
    return p;
  }

  /** Forget one key, or everything. */
  invalidate(key?: string) { if (key === undefined) this.store.clear(); else this.store.delete(key); }
  get size() { return this.store.size; }
}
