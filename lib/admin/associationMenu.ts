// lib/admin/associationMenu.ts
// The association's own menu: the same pages as everyone else's, gathered into the groups an association works in.
// Clubs and Associations appear only when something reports to this association. Pure, so it can be tested.
import type { MenuItem } from "@/app/(admin)/admin/global-config/menuConfig";
import { insightMenuItems } from "@/lib/insights/groups";

export const ASSOC_SECTION_LABELS: Record<string, string> = {
  a_competition: "Competition management",
  a_tournament: "Tournament management",
  a_nominations: "Nominations for tournaments",
  a_selected: "Selected teams",
  a_umpires: "Umpire pool",
  a_clubs: "Clubs",
  a_assocs: "Associations",
  a_people: "People",
  a_insights: "Insights & reports",
  governance: "Access & roles",
  finance: "Finance",
  welfare: "Safety & wellness",
  content: "Content",
  platform: "Configuration",
  other: "More",
};

export const ASSOC_SECTION_ICONS: Record<string, string> = {
  a_competition: "🏑", a_tournament: "🏆", a_nominations: "🗳️", a_selected: "⭐", a_umpires: "🧑‍⚖️", a_clubs: "🏢", a_assocs: "🏛️", a_insights: "📈",
};

interface Def {
  section: string;
  /** Page this opens. */
  href: string;
  label: string;
  icon: string;
  description?: string;
  /** Also offered when no page of the generic menu matches (the page is checked with `opens`). */
  extra?: boolean;
  subItems?: { label: string; href: string; icon: string; description?: string }[];
}

const pathOf = (h: string) => h.split("?")[0];

function defs(a: string): Def[] {
  const x = (p: string) => `/admin/associations/${encodeURIComponent(a)}${p}`;
  const roleCalls = [
    { label: "Players (representative teams)", href: "/admin/nomination-windows?new=rep-team", icon: "🏑", description: "Open nominations for a representative team" },
    { label: "Coaches", href: "/admin/nomination-windows?new=assoc-position&role=coach", icon: "🎓", description: "Ask clubs and associations below for coaches" },
    { label: "Selectors", href: "/admin/nomination-windows?new=assoc-position&role=selector", icon: "📝", description: "Ask for selection panel members" },
    { label: "Umpires", href: "/admin/nomination-windows?new=assoc-position&role=umpire", icon: "🧑‍⚖️", description: "Ask for umpires" },
    { label: "Other officials", href: "/admin/nomination-windows?new=assoc-position&role=official", icon: "📋", description: "Technical officials and others" },
  ];
  return [
    // Competition management
    { section: "a_competition", href: x("/competitions"), label: "Competition setup", icon: "⚙️", description: "Standard competitions, divisions and how they are formed", extra: true },
    { section: "a_competition", href: x("/competition-panel"), label: "Competition panel", icon: "🏑", description: "Run a season: teams, ladder, umpire allocations, publishing", extra: true },
    { section: "a_competition", href: x("/draw-generator"), label: "Draw", icon: "🗓️", description: "Build the fixtures", extra: true },
    { section: "a_competition", href: x("/fixtures-console"), label: "Fixtures", icon: "📅", description: "Reschedule and manage fixtures", extra: true },
    { section: "a_competition", href: "/admin/scorer", label: "Live scorer", icon: "⏱️", description: "Score a match from your phone" },
    { section: "a_competition", href: x("/division-teams"), label: "Divisions & teams", icon: "👥", extra: true },
    { section: "a_competition", href: x("/entries"), label: "Team entries", icon: "📝", description: "Open entries and approve clubs' teams", extra: true },
    { section: "a_competition", href: x("/fantasy"), label: "Fantasy league", icon: "🎯", description: "Switch on tipping for a competition and set the points", extra: true },
    { section: "a_competition", href: x("/finals"), label: "Finals", icon: "🏅", extra: true },
    { section: "a_competition", href: x("/venues"), label: "Venues & pitches", icon: "🏟️", extra: true },
    { section: "a_competition", href: x("/venue-calendar"), label: "Pitch calendar", icon: "🗓️", extra: true },
    { section: "a_competition", href: x("/publishing"), label: "Publishing", icon: "📰", extra: true },
    { section: "a_competition", href: x("/season-rollover"), label: "Season roll-over", icon: "🔁", extra: true },
    { section: "a_competition", href: "/admin/competition-awards", label: "Competition awards", icon: "🏆" },
    { section: "a_competition", href: "/admin/competition-votes", label: "Competition votes", icon: "🗳️" },
    { section: "a_competition", href: "/admin/match-votes", label: "Match votes", icon: "🗳️" },
    { section: "a_competition", href: "/admin/teams", label: "Teams", icon: "👥" },
    { section: "a_competition", href: "/admin/squads", label: "Squads", icon: "🎯" },
    { section: "a_competition", href: "/admin/training", label: "Training", icon: "🏑" },
    { section: "a_competition", href: "/admin/draft", label: "Draft management", icon: "📝" },
    { section: "a_competition", href: "/admin/result-disputes", label: "Result disputes", icon: "⚖️" },
    { section: "a_competition", href: "/admin/awards", label: "Season awards", icon: "🏆" },
    { section: "a_competition", href: "/admin/season-locks", label: "Year-end lock", icon: "🔒" },
    // Tournament management
    { section: "a_tournament", href: "/admin/tournaments", label: "Tournaments", icon: "🏆", description: "Set up tournaments, draws, results", extra: true },
    { section: "a_tournament", href: "/admin/team-tournaments", label: "Tournament fees", icon: "💳" },
    // Nominations
    { section: "a_nominations", href: "/admin/nominations", label: "Periods & eligibility", icon: "📆", description: "Opens and closes by age division, and who can nominate", extra: true },
    { section: "a_nominations", href: "/admin/nomination-windows", label: "Call for nominations", icon: "🗳️", description: "Players, coaches, umpires, selectors, other officials", extra: true, subItems: roleCalls },
    { section: "a_nominations", href: "/admin/ballots", label: "Ballots", icon: "🗳️" },
    { section: "a_nominations", href: "/admin/exemptions", label: "Exemptions", icon: "📎" },
    // Selected teams
    { section: "a_selected", href: "/admin/representative", label: "Representative teams", icon: "⭐", extra: true },
    { section: "a_selected", href: "/admin/selection-panel", label: "Selection panels", icon: "📝", extra: true },
    { section: "a_selected", href: "/admin/selection-events", label: "Trials & selection events", icon: "🏃", extra: true },
    { section: "a_selected", href: x("/selection-policy"), label: "Selection policy", icon: "📜", extra: true },
    { section: "a_selected", href: "/admin/selection-appeals", label: "Selection appeals", icon: "⚖️" },
    { section: "a_selected", href: "/admin/team-availability", label: "Squad availability", icon: "🗓️" },
    // Umpire pool
    { section: "a_umpires", href: "/admin/umpires", label: "Umpires", icon: "🧑‍⚖️" },
    { section: "a_umpires", href: "/admin/technical-officials", label: "Technical officials", icon: "📋" },
    { section: "a_umpires", href: x("/official-register"), label: "Official register", icon: "📒", extra: true },
    { section: "a_umpires", href: x("/technical-register"), label: "Technical register", icon: "🗂️", extra: true },
    { section: "a_umpires", href: x("/officiating-report"), label: "Officiating report", icon: "📊", extra: true },
    { section: "a_umpires", href: x("/match-reports"), label: "Umpire match reports", icon: "📝", extra: true },
    { section: "a_umpires", href: x("/mentor-reports"), label: "Umpire mentor reports", icon: "🎓", extra: true },
    { section: "a_umpires", href: x("/umpire-payments"), label: "Umpire honoraria", icon: "💵", extra: true },
    { section: "a_umpires", href: x("/tournament-official-costs"), label: "Tournament official costs", icon: "🧳", extra: true },
    { section: "a_umpires", href: "/admin/credentials", label: "Credentials", icon: "🎫" },
    { section: "a_umpires", href: "/admin/credential-settings", label: "Credential settings", icon: "⚙️" },
    // Clubs
    { section: "a_clubs", href: "/admin/clubs", label: "Clubs", icon: "🏢" },
    { section: "a_clubs", href: "/admin/clubs/new", label: "Add club", icon: "➕" },
    { section: "a_clubs", href: "/admin/club-registrations", label: "Club registrations", icon: "📋" },
    { section: "a_clubs", href: "/admin/club-health", label: "Club health", icon: "💓" },
    // Associations
    { section: "a_assocs", href: "/admin/associations", label: "Associations", icon: "🏛️" },
    { section: "a_assocs", href: "/admin/associations/new", label: "Add association", icon: "➕" },
    { section: "a_assocs", href: "/admin/association-registrations", label: "Association registrations", icon: "📇" },
    { section: "a_assocs", href: "/admin/associations/hierarchy", label: "Hierarchy", icon: "🌳" },
    // People
    { section: "a_people", href: "/admin/members", label: "Members", icon: "👥" },
    { section: "a_people", href: "/admin/players", label: "Players", icon: "⭐" },
    { section: "a_people", href: "/admin/registrations", label: "Registrations", icon: "📋" },
    { section: "a_people", href: "/admin/volunteer-shifts", label: "Volunteer shifts", icon: "🙋" },
    { section: "a_people", href: "/admin/coaches", label: "Coaches", icon: "🎓" },
    // Insights & reports: one entry, opening the reports grouped as money, people, competition, officials, safety and communications
    { section: "a_insights", href: "/admin/reports", label: "Reports", icon: "📈" },
    { section: "a_insights", href: "/admin/insights", label: "Insights and reports", icon: "📈", description: "Figures for the committee and the AGM, saved and downloadable", extra: true, subItems: insightMenuItems() },
    // Access & roles
    { section: "governance", href: "/admin/accounts", label: "Logins & access", icon: "🔐" },
    { section: "governance", href: "/admin/role-holders", label: "Role holders", icon: "👔" },
    { section: "governance", href: "/admin/role-appointments", label: "Appoint roles", icon: "📌" },
    { section: "governance", href: "/admin/role-requests", label: "Role approvals", icon: "✅" },
    { section: "governance", href: "/admin/role-expiry", label: "Role expiry", icon: "⏳" },
    { section: "governance", href: "/admin/meetings", label: "Meetings & elections", icon: "🏛️" },
    { section: "governance", href: "/admin/audit", label: "Change history", icon: "🧾" },
    { section: "governance", href: "/admin/export-log", label: "Export log", icon: "📤" },
    { section: "governance", href: "/admin/retention", label: "Retention schedule", icon: "🗓️" },
    { section: "governance", href: "/admin/admin-handover", label: "Administrator handover", icon: "🤝" },
    // Finance
    { section: "finance", href: x("/fees"), label: "Fees", icon: "💵", extra: true },
    { section: "finance", href: x("/financials"), label: "Financials", icon: "💰", extra: true },
    { section: "finance", href: x("/fines"), label: "Fines", icon: "⚖️", extra: true },
    { section: "finance", href: "/admin/finance-summary", label: "Treasurer's summary", icon: "🧮" },
    { section: "finance", href: "/admin/books", label: "Books, budget and GST", icon: "📚" },
    { section: "finance", href: "/admin/transfers", label: "Transfers", icon: "🔄" },
    // Safety & wellness
    { section: "welfare", href: "/admin/injuries", label: "Injuries", icon: "🩹" },
    { section: "welfare", href: "/admin/incidents", label: "Incidents", icon: "⚠️" },
    { section: "welfare", href: "/admin/integrity-cases", label: "Concerns and cases", icon: "🛡️" },
    { section: "welfare", href: "/admin/member-protection", label: "Safety protections", icon: "🔒" },
    { section: "welfare", href: "/admin/suspensions", label: "Suspensions", icon: "⛔" },
    { section: "welfare", href: "/admin/disciplinary-register", label: "Disciplinary register", icon: "📕" },
    { section: "welfare", href: "/admin/privacy-requests", label: "Privacy requests", icon: "🔏" },
    { section: "welfare", href: "/admin/privacy-incidents", label: "Data breach register", icon: "🚨" },
    // Content
    { section: "content", href: x("/events"), label: "Events", icon: "📅", extra: true },
    { section: "content", href: "/admin/news", label: "News & media", icon: "📰" },
    { section: "content", href: "/admin/announcements", label: "Announcements", icon: "📣" },
    { section: "content", href: "/admin/surveys", label: "Surveys", icon: "📝" },
    { section: "content", href: "/admin/social", label: "Social pages", icon: "🔗" },
    { section: "content", href: "/admin/settings/home-gallery", label: "Home page gallery", icon: "🖼️" },
    { section: "content", href: x("/communications"), label: "Communications", icon: "✉️", extra: true },
    { section: "content", href: "/admin/shop", label: "Shop and tickets", icon: "🛍️" },
    { section: "content", href: "/admin/deliveries", label: "Delivery log", icon: "📬" },
    { section: "content", href: "/admin/sponsor-report", label: "Sponsor reports", icon: "🤝" },
    { section: "content", href: "/admin/sponsor-bookings", label: "Sponsor bookings", icon: "📅" },
    { section: "content", href: x("/website"), label: "Website pages", icon: "🌐", extra: true },
    // Configuration
    { section: "platform", href: "/admin/configuration/lists", label: "Lists", icon: "📚" },
    { section: "platform", href: "/admin/configuration/club", label: "Branding & website", icon: "🎨" },
    { section: "platform", href: "/admin/configuration/fees", label: "Fee configuration", icon: "💰" },
    { section: "platform", href: "/admin/associations/positions", label: "Committee positions", icon: "👔" },
    { section: "platform", href: "/admin/bulk-import", label: "Bulk import", icon: "📥" },
    { section: "platform", href: "/admin/users", label: "Users", icon: "👤" },
    { section: "platform", href: "/admin/problem-reports", label: "Reported problems", icon: "🛟" },
    { section: "platform", href: "/admin/onboarding", label: "Set up an organisation", icon: "🚀" },
    { section: "platform", href: "/admin/training-outbox", label: "Training outbox", icon: "📤" },
    { section: "platform", href: x("/edit"), label: "Association details", icon: "🏛️", extra: true },
  ];
}

/** Sections that stay as they are in the generic menu (a person's own pages). */
const KEEP = new Set(["workspace", "overview", "personal", "participation"]);

export interface AssocMenuInput {
  /** The generic menu, already filtered to what this person may see and with this organisation's links filled in. */
  items: MenuItem[];
  associationId: string;
  orgBelow?: { clubs: number; associations: number };
  /** Whether this person may open an extra page the generic menu does not list. */
  opens: (path: string) => boolean;
}

function flatten(items: MenuItem[], out: Map<string, MenuItem> = new Map()): Map<string, MenuItem> {
  for (const it of items) {
    const p = pathOf(it.href);
    if (p && p !== "#" && !out.has(p)) out.set(p, it);
    if (it.subItems) flatten(it.subItems, out);
  }
  return out;
}

export function regroupForAssociation({ items, associationId, orgBelow, opens }: AssocMenuInput): MenuItem[] {
  const index = flatten(items);
  const placed = new Set<string>();
  const placedLabels = new Set<string>();
  const out: MenuItem[] = items.filter((i) => i.section && KEEP.has(i.section));

  for (const d of defs(associationId)) {
    if (d.section === "a_clubs" && !(orgBelow && orgBelow.clubs > 0)) continue;
    if (d.section === "a_assocs" && !(orgBelow && orgBelow.associations > 0)) continue;
    const p = pathOf(d.href);
    if (placed.has(p)) continue;
    const known = index.get(p);
    if (!known && !(d.extra && opens(p))) continue;
    placed.add(p);
    placedLabels.add(d.label.toLowerCase());
    const sub = d.subItems?.filter((s) => opens(pathOf(s.href)) || index.has(pathOf(s.href)));
    out.push({
      label: d.label,
      href: d.href,
      icon: d.icon || known?.icon || "•",
      description: d.description ?? known?.description,
      section: d.section,
      allowedRoles: known?.allowedRoles,
      areas: known?.areas,
      ...(sub?.length ? { subItems: sub.map((s) => ({ ...s, section: undefined })) } : known?.subItems?.length ? { subItems: known.subItems } : {}),
    });
  }

  // Anything else this person can open that is not named above goes under "More" rather than being lost.
  for (const it of items) {
    if (it.section && KEEP.has(it.section)) continue;
    const p = pathOf(it.href);
    const subPaths = (it.subItems ?? []).map((s) => pathOf(s.href));
    // Pages for clubs and associations below are left out when nothing reports to this association; a page the
    // association's groups already list under another link (Website pages) is not repeated.
    if (/^\/admin\/(clubs|associations|club-registrations|association-registrations|club-health)(\/|$)/.test(p)) continue;
    if (placedLabels.has(it.label.toLowerCase())) continue;
    if (placed.has(p) || (subPaths.length > 0 && subPaths.every((sp) => placed.has(sp)))) continue;
    if (/^\/admin\/(clubs|associations)(\/|$)/.test(p) && (it.label === "Match rosters" || it.label === "League setup")) continue;
    out.push({ ...it, section: "other" });
  }
  return out;
}
