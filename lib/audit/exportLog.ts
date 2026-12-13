// lib/audit/exportLog.ts
// The export audit trail: every report, spreadsheet and data download is recorded (who, when, what, from which organisation, with which
// filters, how big, and how sensitive it was), so an association can answer "who took this data out, and when?". Pure rules here;
// the wrapper that writes entries is auditedExport.ts. The file's contents are never stored, only facts about the download.
import type { Document, Filter } from "mongodb";

export const EXPORT_LOG = "export_log";

/** How sensitive the download is. Set per route; a route can't be quieter than what it exports. */
export const LEVELS = ["public", "counts", "organisation", "personal", "sensitive"] as const;
export type Level = (typeof LEVELS)[number];
export const LEVEL_LABEL: Record<Level, string> = { public: "Public information", counts: "Counts only, nobody named", organisation: "Organisation figures (money, results)", personal: "Names and personal details", sensitive: "Sensitive (health, safety, conduct, children)" };

export const FORMATS = ["csv", "xlsx", "pdf", "json", "ics", "zip", "other"] as const;
export type Format = (typeof FORMATS)[number];

export interface ExportEntry {
  exportId: string; at: string;
  userId: string; userEmail?: string; userName?: string; role?: string;
  actorScope?: { associationId?: string; clubId?: string };
  scope?: { associationId?: string; clubId?: string };
  report: string; reportLabel: string; level: Level; format: Format; filename?: string; bytes?: number; rows?: number;
  filters?: Record<string, string>; path: string; ip?: string; userAgent?: string;
}

/** What kind of file a response is, from its headers. Null when it isn't a download (a normal page of data). */
export function classifyDownload(h: { get(n: string): string | null }): { format: Format; filename?: string } | null {
  const disp = h.get("content-disposition") ?? "";
  const type = (h.get("content-type") ?? "").toLowerCase();
  const filename = /filename\*?=(?:UTF-8'')?"?([^";]+)"?/i.exec(disp)?.[1]?.trim();
  const byType: Format | null = type.includes("csv") ? "csv" : type.includes("spreadsheetml") || type.includes("ms-excel") ? "xlsx" : type.includes("pdf") ? "pdf" : type.includes("calendar") ? "ics" : type.includes("zip") ? "zip" : type.includes("json") ? "json" : null;
  const byName: Format | null = filename ? ((/\.([a-z0-9]+)$/i.exec(filename)?.[1] ?? "").toLowerCase() as Format) : null;
  const fmt = byType ?? (byName && FORMATS.includes(byName) ? byName : null);
  if (/attachment/i.test(disp)) return { format: fmt ?? "other", filename };
  if (fmt && fmt !== "json" && fmt !== "ics") return { format: fmt, filename }; // a csv/xlsx/pdf/zip sent inline is still a download
  return null;
}

const SECRET = /token|secret|key|password|auth|signature|code/i;
/** Query values worth keeping with the entry (dates, kinds, seasons), never anything that looks like a credential. */
export function sanitiseFilters(sp: URLSearchParams): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of sp) { if (!SECRET.test(k) && out[k] === undefined && Object.keys(out).length < 20) out[k] = v.slice(0, 80); }
  return out;
}

// ── Date ranges ─────────────────────────────────────────────────────────────

export const RANGES = ["3m", "6m", "12m", "custom", "all"] as const;
export type Range = (typeof RANGES)[number];
export const RANGE_LABEL: Record<Range, string> = { "3m": "Last 3 months", "6m": "Last 6 months", "12m": "Last 12 months", custom: "Between two dates", all: "All time" };
const day = (s: unknown): string | undefined => (typeof s === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) ? s : undefined);

export const brisbaneDay = (now: Date) => new Date(now.getTime() + 10 * 3_600_000).toISOString().slice(0, 10);

/** The same day N months earlier (31 March minus one month is 28/29 February). */
export function monthsBefore(today: string, n: number): string {
  const [y, m, d] = today.split("-").map(Number);
  const t = new Date(Date.UTC(y, m - 1 - n, 1));
  const last = new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth() + 1, 0)).getUTCDate();
  return new Date(Date.UTC(t.getUTCFullYear(), t.getUTCMonth(), Math.min(d, last))).toISOString().slice(0, 10);
}

/** Turns a preset or two dates into the days to search, inclusive. Dates given win over the preset. */
export function resolveRange(q: { range?: string; from?: string; to?: string }, now = new Date()): { ok: true; from?: string; to?: string; range: Range } | { ok: false; error: string } {
  const today = brisbaneDay(now);
  const from = day(q.from), to = day(q.to);
  if (q.from && !from) return { ok: false, error: "The start date isn't a date." };
  if (q.to && !to) return { ok: false, error: "The end date isn't a date." };
  if (from || to) {
    if (from && to && from > to) return { ok: false, error: "The start date is after the end date." };
    return { ok: true, from, to, range: "custom" };
  }
  const r = (RANGES as readonly string[]).includes(q.range ?? "") ? (q.range as Range) : "3m";
  if (r === "all" || r === "custom") return { ok: true, range: r === "custom" ? "all" : r };
  return { ok: true, from: monthsBefore(today, Number(r.slice(0, -1))), to: today, range: r };
}

// ── Who may see what, and the query ─────────────────────────────────────────

export interface ExportQuery {
  from?: string; to?: string; person?: string; report?: string; format?: string; level?: string; role?: string; associationId?: string; clubId?: string; text?: string; before?: string;
}
export interface Caller { role: string; associationId?: string | null; clubId?: string | null }
export type ScopeCheck = { associationOk: (id: string) => Promise<boolean>; clubOk: (id: string) => Promise<boolean>; clubsOfAssociation: (id: string) => Promise<string[]> };
export const LOG_ROLES = ["super-admin", "association-admin", "club-admin"] as const;
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** The MongoDB filter for the log, limited to what the caller may see: everything, their association and its clubs, or their club. */
export async function buildExportFilter(caller: Caller, q: ExportQuery, check: ScopeCheck): Promise<{ ok: true; filter: Filter<Document> } | { ok: false; status: number; error: string }> {
  if (!(LOG_ROLES as readonly string[]).includes(caller.role)) return { ok: false, status: 403, error: "Only platform, association and club administrators can see the export log." };
  const isSuper = caller.role === "super-admin";
  let { associationId, clubId } = q;
  if (!isSuper && !associationId && !clubId) {
    if (caller.role === "club-admin" && caller.clubId) clubId = caller.clubId;
    else if (caller.associationId) associationId = caller.associationId;
    else return { ok: false, status: 400, error: "Choose an association or club." };
  }
  const and: Filter<Document>[] = [];
  if (clubId) {
    if (!isSuper && !(await check.clubOk(clubId))) return { ok: false, status: 403, error: "That club isn't yours to view." };
    and.push({ $or: [{ "scope.clubId": clubId }, { "actorScope.clubId": clubId }] });
  } else if (associationId) {
    if (!isSuper && !(await check.associationOk(associationId))) return { ok: false, status: 403, error: "That association isn't yours to view." };
    const clubs = await check.clubsOfAssociation(associationId);
    and.push({ $or: [{ "scope.associationId": associationId }, { "actorScope.associationId": associationId }, ...(clubs.length ? [{ "scope.clubId": { $in: clubs } }, { "actorScope.clubId": { $in: clubs } }] : [])] });
  }
  if (q.person) and.push({ $or: [{ userEmail: { $regex: esc(q.person), $options: "i" } }, { userName: { $regex: esc(q.person), $options: "i" } }] });
  if (q.report) and.push({ report: q.report });
  if (q.format && (FORMATS as readonly string[]).includes(q.format)) and.push({ format: q.format });
  if (q.level && (LEVELS as readonly string[]).includes(q.level)) and.push({ level: q.level });
  if (q.role) and.push({ role: q.role });
  if (q.text) and.push({ $or: [{ reportLabel: { $regex: esc(q.text), $options: "i" } }, { filename: { $regex: esc(q.text), $options: "i" } }] });
  const at: Record<string, string> = {};
  if (q.from) at.$gte = `${q.from}T00:00:00+10:00`;
  if (q.to) at.$lte = `${q.to}T23:59:59.999+10:00`;
  if (q.before) at.$lt = q.before;
  if (Object.keys(at).length) and.push({ at });
  return { ok: true, filter: and.length ? { $and: and } : {} };
}

// ── Summary and file ────────────────────────────────────────────────────────

export interface Summary { total: number; people: number; bytes: number; rows: number; personal: number; byReport: { report: string; label: string; count: number }[]; byPerson: { person: string; count: number; personal: number }[]; byFormat: { format: string; count: number }[]; byLevel: { level: string; count: number }[]; byDay: { day: string; count: number }[] }

export function summarise(entries: Pick<ExportEntry, "at" | "userId" | "userEmail" | "userName" | "report" | "reportLabel" | "format" | "level" | "bytes" | "rows">[]): Summary {
  const count = <T,>(rows: T[], key: (r: T) => string) => { const m = new Map<string, number>(); for (const r of rows) m.set(key(r), (m.get(key(r)) ?? 0) + 1); return m; };
  const personOf = (e: { userEmail?: string; userName?: string; userId: string }) => e.userName ? `${e.userName}${e.userEmail ? ` (${e.userEmail})` : ""}` : e.userEmail ?? e.userId;
  const isPersonal = (e: { level: string }) => e.level === "personal" || e.level === "sensitive";
  const people = new Map<string, { count: number; personal: number }>();
  for (const e of entries) { const k = personOf(e); const c = people.get(k) ?? { count: 0, personal: 0 }; c.count++; if (isPersonal(e)) c.personal++; people.set(k, c); }
  const labels = new Map(entries.map((e) => [e.report, e.reportLabel]));
  return {
    total: entries.length, people: people.size, bytes: entries.reduce((n, e) => n + (e.bytes ?? 0), 0), rows: entries.reduce((n, e) => n + (e.rows ?? 0), 0), personal: entries.filter(isPersonal).length,
    byReport: [...count(entries, (e) => e.report)].map(([report, c]) => ({ report, label: labels.get(report) ?? report, count: c })).sort((a, b) => b.count - a.count),
    byPerson: [...people].map(([person, v]) => ({ person, ...v })).sort((a, b) => b.count - a.count).slice(0, 25),
    byFormat: [...count(entries, (e) => e.format)].map(([format, c]) => ({ format, count: c })).sort((a, b) => b.count - a.count),
    byLevel: [...count(entries, (e) => e.level)].map(([level, c]) => ({ level, count: c })).sort((a, b) => LEVELS.indexOf(b.level as Level) - LEVELS.indexOf(a.level as Level)),
    byDay: [...count(entries, (e) => brisbaneDay(new Date(e.at)))].map(([d, c]) => ({ day: d, count: c })).sort((a, b) => a.day.localeCompare(b.day)),
  };
}

const cell = (v: unknown) => { const s = v === undefined || v === null ? "" : String(v); const safe = /^[=+\-@\t\r]/.test(s) ? `'${s}` : s; return /[",\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe; };
/** The log as a spreadsheet file (formula-looking text is neutralised so opening it can't run anything). */
export function logToCsv(entries: ExportEntry[]): string {
  const head = ["When (Brisbane)", "Person", "Email", "Role", "Report", "Format", "File", "Sensitivity", "Rows", "Size (KB)", "Association", "Club", "Filters used", "IP address"];
  const rows = entries.map((e) => [new Date(e.at).toLocaleString("en-AU", { timeZone: "Australia/Brisbane" }), e.userName, e.userEmail, e.role, e.reportLabel, e.format, e.filename, LEVEL_LABEL[e.level] ?? e.level, e.rows, e.bytes === undefined ? "" : Math.ceil(e.bytes / 1024), e.scope?.associationId ?? e.actorScope?.associationId, e.scope?.clubId ?? e.actorScope?.clubId, e.filters ? Object.entries(e.filters).map(([k, v]) => `${k}=${v}`).join("; ") : "", e.ip]);
  return [head, ...rows].map((r) => r.map(cell).join(",")).join("\n");
}
