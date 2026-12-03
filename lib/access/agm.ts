// lib/access/agm.ts
// Terms for appointments made at an AGM or committee meeting: positions run for a year and end by themselves.

/** One year after the meeting (the next AGM), as YYYY-MM-DD. */
export function defaultTermEnd(meetingDate: string | Date): string {
  const d = typeof meetingDate === "string" ? new Date(meetingDate + "T00:00:00Z") : new Date(meetingDate);
  if (Number.isNaN(d.getTime())) return "";
  d.setUTCFullYear(d.getUTCFullYear() + 1);
  return d.toISOString().slice(0, 10);
}

/** A valid term end (a future date, at most 5 years away) as an end-of-day ISO time, or an error. */
export function cleanTermEnd(input: unknown, now: Date = new Date()): { ok: true; value: string | undefined } | { ok: false; error: string } {
  if (input === undefined || input === null || input === "") return { ok: true, value: undefined };
  const s = String(input).slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return { ok: false, error: "Term end must be a date" };
  const d = new Date(s + "T23:59:59.000Z");
  if (Number.isNaN(d.getTime())) return { ok: false, error: "Term end must be a date" };
  if (d <= now) return { ok: false, error: "Term end must be in the future" };
  if (d.getTime() - now.getTime() > 5 * 366 * 86_400_000) return { ok: false, error: "Term end can't be more than 5 years away" };
  return { ok: true, value: d.toISOString() };
}
