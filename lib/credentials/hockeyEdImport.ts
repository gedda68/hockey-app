// lib/credentials/hockeyEdImport.ts
// Brings accreditations from a HockeyEd (eTrainU) report into the credentials register. Hockey Australia's learning platform has no
// public lookup, so an association exports its accreditation report and imports it here. Nothing is guessed about the file:
// column names are matched loosely, each course is mapped to a kind and level in a table the association controls, and a
// preview lists everything that couldn't be matched before anything is saved. Pure: no database.
import type { Ladder, Kind } from "@/lib/credentials/rules";
import { KINDS, VERIFIER_ROLES, SAFETY_SCHEMES } from "@/lib/credentials/rules";

export type Row = Record<string, string>;

/** Header aliases (lower-case, letters and digits only) for each field we read. */
const ALIASES: Record<string, string[]> = {
  memberNumber: ["membernumber", "membershipno", "membershipnumber", "memberno", "memberid", "memberno", "hockeyid", "hanumber", "membershipid", "registrationnumber", "participantid", "externalid"],
  email: ["email", "emailaddress", "primaryemail", "useremail"],
  firstName: ["firstname", "givenname", "first", "givennames"],
  lastName: ["lastname", "surname", "familyname", "last"],
  name: ["name", "fullname", "learner", "learnername", "participant"],
  dob: ["dob", "dateofbirth", "birthdate"],
  course: ["course", "coursename", "accreditation", "accreditationname", "qualification", "qualificationname", "unit", "program", "programname", "title", "coursetitle"],
  achievedOn: ["achieved", "dateachieved", "completed", "completiondate", "datecompleted", "issued", "issuedate", "dateissued", "awarded", "dateawarded", "startdate", "completedon"],
  expiresOn: ["expiry", "expirydate", "expires", "expiredate", "validuntil", "renewaldate", "renewby", "expirationdate", "dueforrenewal", "validto"],
  status: ["status", "result", "outcome", "completionstatus", "accreditationstatus"],
};
const key = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export interface Parsed {
  memberNumber: string; email: string; firstName: string; lastName: string; dob: string;
  course: string; achievedOn: string | null; expiresOn: string | null; noExpiry: boolean; status: string; dateProblem?: string;
}

/** The columns found for each field, so the preview can say what it read (and what it couldn't). */
export function detectColumns(row: Row): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [field, names] of Object.entries(ALIASES)) out[field] = Object.keys(row).find((h) => names.includes(key(h)));
  return out;
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];
const iso = (y: number, m: number, d: number) => {
  const dt = new Date(Date.UTC(y, m - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === m - 1 && dt.getUTCDate() === d ? dt.toISOString().slice(0, 10) : null;
};

/** yyyy-mm-dd, d/m/yyyy (Australian order), d-m-yyyy, "5 Mar 2027", or a timestamp starting yyyy-mm-dd. Null when it isn't a date. */
export function parseDate(raw: string): string | null {
  const s = raw.trim();
  let m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (m) return iso(+m[1], +m[2], +m[3]);
  m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})/.exec(s);
  if (m) return iso(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]);
  m = /^(\d{1,2})\s+([A-Za-z]{3})[a-z]*\.?,?\s+(\d{4})/.exec(s);
  if (m) { const mi = MONTHS.indexOf(m[2].toLowerCase()); return mi < 0 ? null : iso(+m[3], mi + 1, +m[1]); }
  return null;
}

const FOREVER = /^(|-|--|n\/?a|na|nil|none|never|no expiry|no expiration|not applicable|does not expire|doesn'?t expire|lifetime|life|permanent|forever|unlimited)$/i;
export const isForever = (raw: string) => FOREVER.test(raw.trim());

const DONE = /^(|complete|completed|achieved|competent|current|active|accredited|pass|passed|valid|recognised|recognized|granted|issued|expired)$/i;

export function parseRow(row: Row, cols = detectColumns(row)): Parsed {
  const get = (f: string) => (cols[f] ? String(row[cols[f]!] ?? "").trim() : "");
  let first = get("firstName"), last = get("lastName");
  if (!first && !last && get("name")) { const parts = get("name").replace(/,/g, " , ").split(/\s+/); const comma = parts.indexOf(","); if (comma > 0) { last = parts.slice(0, comma).join(" "); first = parts.slice(comma + 1).join(" "); } else { first = parts[0] ?? ""; last = parts.slice(1).join(" "); } }
  const achieved = get("achievedOn"), expiry = get("expiresOn");
  const a = achieved ? parseDate(achieved) : null;
  const forever = isForever(expiry);
  const e = forever ? null : parseDate(expiry);
  let dateProblem: string | undefined;
  if (achieved && !a) dateProblem = `Couldn't read the date achieved "${achieved}"`;
  else if (!forever && expiry && !e) dateProblem = `Couldn't read the expiry date "${expiry}"`;
  return { memberNumber: get("memberNumber"), email: get("email").toLowerCase(), firstName: first, lastName: last, dob: get("dob") ? parseDate(get("dob")) ?? "" : "", course: get("course"), achievedOn: a, expiresOn: e, noExpiry: forever, status: get("status"), dateProblem };
}

// ── Course → kind and level ─────────────────────────────────────────────────

export const courseKey = (name: string) => name.toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();

export interface CourseMap { courseKey: string; courseName: string; kind: Kind; levelKey?: string; scheme?: string; ignore?: boolean }

/**
 * A starting guess for an unmapped course, shown for a person to confirm (never applied silently).
 * Kind comes from the words in the name; the level is the ladder level whose name appears in it, else undefined.
 */
export function suggestMapping(courseName: string, ladders: Partial<Record<Kind, Ladder>>): { kind?: Kind; levelKey?: string; scheme?: string } {
  const n = courseKey(courseName);
  const safety = SAFETY_SCHEMES.find((s) => n.includes(courseKey(s.label)) || (s.key === "first-aid" && /first aid|cpr/.test(n)) || (s.key === "concussion" && /concussion/.test(n)) || (s.key === "child-safety" && /child|safeguard|integrity|working with children/.test(n)) || (s.key === "code-of-conduct" && /code of conduct/.test(n)));
  if (safety) return { kind: "safety", scheme: safety.key };
  const kind: Kind | undefined = /umpir/.test(n) ? "umpire" : /technical|scorer|timekeep|video umpire|match official/.test(n) ? "technical" : /coach/.test(n) ? "coach" : undefined;
  if (!kind) return {};
  const ladder = ladders[kind] ?? [];
  const lvl = [...ladder].sort((a, b) => b.label.length - a.label.length).find((l) => n.includes(courseKey(l.label)) || n.includes(courseKey(l.key)));
  return { kind, levelKey: lvl?.key };
}

// ── Matching people ─────────────────────────────────────────────────────────

export interface MemberLite { memberId: string; memberNumber?: string; email?: string; firstName: string; lastName: string; dob?: string; clubId?: string }
const nm = (s: string) => s.toLowerCase().replace(/[^a-z]/g, "");

export type Match = { ok: true; member: MemberLite } | { ok: false; reason: "unmatched" | "ambiguous"; detail: string };

/** Member number, then email, then name + date of birth. More than one candidate is never guessed between. */
export function matchMember(p: Pick<Parsed, "memberNumber" | "email" | "firstName" | "lastName" | "dob">, members: MemberLite[]): Match {
  const pick = (found: MemberLite[], how: string): Match | null => found.length === 1 ? { ok: true, member: found[0] } : found.length > 1 ? { ok: false, reason: "ambiguous", detail: `${found.length} members share that ${how}` } : null;
  if (p.memberNumber) { const r = pick(members.filter((m) => m.memberNumber && m.memberNumber.trim().toLowerCase() === p.memberNumber.toLowerCase()), "member number"); if (r) return r; }
  if (p.email) { const r = pick(members.filter((m) => m.email && m.email.trim().toLowerCase() === p.email), "email address"); if (r) return r; }
  if (p.firstName && p.lastName && p.dob) { const r = pick(members.filter((m) => nm(m.firstName) === nm(p.firstName) && nm(m.lastName) === nm(p.lastName) && m.dob === p.dob), "name and date of birth"); if (r) return r; }
  return { ok: false, reason: "unmatched", detail: p.memberNumber || p.email ? "No member in your area has that member number or email" : "No member number or email in the row, and name plus date of birth didn't match anyone" };
}

// ── Planning an import ──────────────────────────────────────────────────────

export interface Existing { memberId: string; kind: Kind; levelKey?: string; scheme?: string; issuedOn: string; expiresOn?: string | null; status: string; credentialId: string }
export type Outcome = "new" | "update" | "unchanged" | "unmapped" | "ignored" | "unmatched" | "ambiguous" | "not_completed" | "bad_date" | "no_date" | "no_permission";

export interface PlannedRow {
  line: number; outcome: Outcome; detail?: string; course: string; person: string;
  memberId?: string; kind?: Kind; levelKey?: string; levelLabel?: string; levelRank?: number; scheme?: string; schemeLabel?: string;
  issuedOn?: string; expiresOn?: string | null; credentialId?: string;
}

export interface PlanInput {
  rows: Row[]; map: CourseMap[]; members: MemberLite[]; existing: Existing[]; ladders: Partial<Record<Kind, Ladder>>;
  /** Role of the person importing; each kind needs its verifying office. */
  role: string;
}

export function planImport(i: PlanInput): PlannedRow[] {
  const byCourse = new Map(i.map.map((m) => [m.courseKey, m]));
  const seen = new Set<string>();
  const out: PlannedRow[] = [];
  i.rows.forEach((row, idx) => {
    const p = parseRow(row);
    const base = { line: idx + 2, course: p.course, person: `${p.firstName} ${p.lastName}`.trim() || p.email || p.memberNumber || "(no name)" };
    if (!p.course) return void out.push({ ...base, outcome: "unmapped", detail: "No course or accreditation name in this row" });
    if (!DONE.test(p.status.trim())) return void out.push({ ...base, outcome: "not_completed", detail: `Status "${p.status}" isn't a completed accreditation` });
    if (p.dateProblem) return void out.push({ ...base, outcome: "bad_date", detail: p.dateProblem });
    const map = byCourse.get(courseKey(p.course));
    if (!map) return void out.push({ ...base, outcome: "unmapped", detail: "Map this course to a level first" });
    if (map.ignore) return void out.push({ ...base, outcome: "ignored", detail: "Course set to be ignored" });
    if (!(VERIFIER_ROLES[map.kind] ?? []).includes(i.role)) return void out.push({ ...base, outcome: "no_permission", kind: map.kind, detail: `Only the ${map.kind} verifying office can import ${map.kind} accreditations` });
    if (!p.achievedOn) return void out.push({ ...base, outcome: "no_date", detail: "No date achieved in this row" });
    const m = matchMember(p, i.members);
    if (!m.ok) return void out.push({ ...base, outcome: m.reason, detail: m.detail });
    const lvl = map.kind === "safety" ? undefined : (i.ladders[map.kind] ?? []).find((l) => l.key === map.levelKey);
    const scheme = map.kind === "safety" ? SAFETY_SCHEMES.find((s) => s.key === map.scheme) : undefined;
    if (map.kind !== "safety" && !lvl) return void out.push({ ...base, outcome: "unmapped", detail: "That course's level isn't on this association's ladder any more" });
    const planned: PlannedRow = {
      ...base, outcome: "new", memberId: m.member.memberId, kind: map.kind, levelKey: lvl?.key, levelLabel: lvl?.label, levelRank: lvl?.rank, scheme: scheme?.key, schemeLabel: scheme?.label,
      issuedOn: p.achievedOn, expiresOn: p.expiresOn,
    };
    const dup = `${planned.memberId}|${planned.kind}|${planned.levelKey ?? planned.scheme}|${planned.issuedOn}`;
    if (seen.has(dup)) return void out.push({ ...planned, outcome: "unchanged", detail: "Repeated in this file" });
    seen.add(dup);
    const same = i.existing.find((e) => e.memberId === planned.memberId && e.kind === planned.kind && (e.levelKey ?? e.scheme) === (planned.levelKey ?? planned.scheme) && e.issuedOn === planned.issuedOn && ["verified", "pending"].includes(e.status));
    if (same) {
      const changed = (same.expiresOn ?? null) !== (planned.expiresOn ?? null);
      return void out.push({ ...planned, outcome: changed ? "update" : "unchanged", credentialId: same.credentialId, detail: changed ? `Renewal date ${same.expiresOn ?? "none"} → ${planned.expiresOn ?? "none"}` : "Already in the register" });
    }
    out.push(planned);
  });
  return out;
}

export const SAVES: Outcome[] = ["new", "update"];
export const summarise = (rows: PlannedRow[]): Record<Outcome, number> => {
  const s = Object.fromEntries((["new", "update", "unchanged", "unmapped", "ignored", "unmatched", "ambiguous", "not_completed", "bad_date", "no_date", "no_permission"] as Outcome[]).map((o) => [o, 0])) as Record<Outcome, number>;
  for (const r of rows) s[r.outcome]++;
  return s;
};

/** Distinct courses in the file that still need a mapping, each with a suggested starting point. */
export function unmappedCourses(rows: Row[], map: CourseMap[], ladders: Partial<Record<Kind, Ladder>>) {
  const have = new Set(map.map((m) => m.courseKey));
  const seen = new Map<string, { courseKey: string; courseName: string; rows: number; suggestion: ReturnType<typeof suggestMapping> }>();
  for (const r of rows) {
    const c = parseRow(r).course;
    if (!c || have.has(courseKey(c))) continue;
    const k = courseKey(c);
    const cur = seen.get(k);
    if (cur) cur.rows++; else seen.set(k, { courseKey: k, courseName: c, rows: 1, suggestion: suggestMapping(c, ladders) });
  }
  return [...seen.values()].sort((a, b) => b.rows - a.rows);
}

export const isKind = (s: unknown): s is Kind => KINDS.includes(s as Kind);
