// lib/onboarding/rules.ts
// Setting up a new association or club in one guided flow, and the setup checklist that follows.
// Pure: the route does the reads and writes.

export type Kind = "club" | "association";

/** Names that would clash with the app's own addresses if used as a club's web address. */
export const RESERVED_SLUGS = ["www", "admin", "api", "app", "login", "auth", "static", "assets", "public", "mail", "support", "help", "status", "new", "edit", "dashboard", "portal", "cdn", "dev", "staging", "test"];

export const slugify = (s: string): string => s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/&/g, " and ").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);

const HEX = /^#[0-9a-fA-F]{6}$/;
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const SLUG = /^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$/;

export interface OnboardInput {
  kind: Kind;
  name: string;
  id: string;                   // club id / association id; also the web address
  code?: string;                // associations only: short code, e.g. "BHA"
  parentAssociationId?: string; // required for clubs
  primaryColor?: string; secondaryColor?: string; accentColor?: string; logoUrl?: string;
  admin: { firstName: string; lastName: string; email: string; username?: string };
}

export function validateOnboard(i: OnboardInput): string[] {
  const out: string[] = [];
  if (!i.name?.trim()) out.push("Give the organisation a name");
  else if (i.name.trim().length > 120) out.push("The name is too long");
  if (!SLUG.test(i.id ?? "")) out.push("The web address needs 3 to 40 lowercase letters, numbers or hyphens");
  else if (RESERVED_SLUGS.includes(i.id)) out.push(`"${i.id}" is reserved. Choose another web address`);
  if (i.kind === "club" && !i.parentAssociationId?.trim()) out.push("Choose the association this club belongs to");
  if (i.kind === "association" && !/^[A-Za-z0-9]{2,12}$/.test(i.code ?? "")) out.push("An association needs a short code of 2 to 12 letters or numbers");
  for (const [k, v] of [["primary", i.primaryColor], ["secondary", i.secondaryColor], ["accent", i.accentColor]] as const) if (v && !HEX.test(v)) out.push(`The ${k} colour must look like #06054e`);
  if (i.logoUrl && !/^https?:\/\/\S+$/i.test(i.logoUrl) && !i.logoUrl.startsWith("/")) out.push("The logo address isn't valid");
  if (!i.admin?.firstName?.trim() || !i.admin?.lastName?.trim()) out.push("Enter the first administrator's name");
  if (!EMAIL.test(i.admin?.email ?? "")) out.push("Enter the first administrator's email address");
  if (i.admin?.username && !/^[a-z0-9._-]{3,40}$/.test(i.admin.username)) out.push("The username needs 3 to 40 lowercase letters, numbers, dots, hyphens or underscores");
  return out;
}

export const adminRoleFor = (k: Kind) => (k === "club" ? "club-admin" : "association-admin");

export const defaultUsername = (id: string) => `${id.replace(/[^a-z0-9]+/g, "-")}-admin`;

/** Key positions seeded vacant on a new club. Filling them is part of the setup checklist. */
export const CLUB_POSITIONS = ["President", "Vice President", "Secretary", "Treasurer", "Registrar", "Coach Coordinator", "Junior Coordinator", "Committee Member"];

/** A password for the first administrator: shown once, and they must change it at first sign-in. */
export function oneTimePassword(bytes: Uint8Array): string {
  const alphabet = "abcdefghjkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("");
}

// ── Setup checklist ────────────────────────────────────────────────────────────────────────────────────────────────

export interface OrgFacts { hasLogo: boolean; adminSignedIn: boolean; positionsFilled: number; hasFees: boolean; teams: number; competitions: number; members: number; clubs: number }
export interface Step { key: string; label: string; done: boolean }

export function setupSteps(kind: Kind, f: OrgFacts): { steps: Step[]; done: number; total: number } {
  const common: Step[] = [
    { key: "created", label: "Organisation created", done: true },
    { key: "branding", label: "Logo added", done: f.hasLogo },
    { key: "admin", label: "First administrator has signed in", done: f.adminSignedIn },
    { key: "positions", label: "A committee position filled", done: f.positionsFilled > 0 },
    { key: "fees", label: "Fees set", done: f.hasFees },
  ];
  const specific: Step[] = kind === "club"
    ? [{ key: "teams", label: "A team created", done: f.teams > 0 }, { key: "members", label: "Members added", done: f.members > 0 }]
    : [{ key: "clubs", label: "A club added", done: f.clubs > 0 }, { key: "competitions", label: "A competition set up", done: f.competitions > 0 }];
  const steps = [...common, ...specific];
  return { steps, done: steps.filter((s) => s.done).length, total: steps.length };
}

// ── Oversight ──────────────────────────────────────────────────────────────────────────────────────────────────────

export type Light = "red" | "amber" | "green";
export interface CheckCount { id: string; title: string; severity: "high" | "medium" | "low"; count: number }

/** Red when a serious check has anything outstanding, amber for any other outstanding check, otherwise green. */
export function trafficLight(checks: CheckCount[]): Light {
  if (checks.some((c) => c.severity === "high" && c.count > 0)) return "red";
  return checks.some((c) => c.count > 0) ? "amber" : "green";
}

/** Counts only: no names, no member ids, no detail. */
export function countsOnly(checks: { id: string; title: string; severity: "high" | "medium" | "low"; count: number }[]): CheckCount[] {
  return checks.map((c) => ({ id: c.id, title: c.title, severity: c.severity, count: c.count }));
}
