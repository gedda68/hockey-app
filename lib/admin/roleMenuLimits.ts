// lib/admin/roleMenuLimits.ts
// What each role is NOT offered in the sidebar, even though the page may exist and open for others.
// The generic menu lists a page for every role that may open it; a few roles may open far more than they have a
// reason to be shown (a media officer does not need draws or the books). This trims the menu only: whether a page
// opens, and what can be saved there, is still decided by the route rules and the permission checks on each API.
// Pure, so it can be tested.
import type { MenuItem } from "@/app/(admin)/admin/global-config/menuConfig";

const pathOf = (h: string) => h.split("?")[0];

/** Money pages: fees, financials, fines, the treasurer's summary and the books. */
const MONEY = [/\/(fees|financials|fines)$/, /^\/admin\/(finance-summary|books|team-tournaments)$/];
/** Running the competition: draws, fixtures, finals, venues, publishing and roll-over. */
const COMPETITION_RUNNING = [/\/(draw-generator|fixtures-console|finals|venues|venue-calendar|publishing|season-rollover)$/];
/** Umpire pay and costs. */
const OFFICIAL_PAY = [/\/(umpire-payments|tournament-official-costs)$/];
/** Selection: panels, trials, policy and the representative teams. */
const SELECTION = [/^\/admin\/(representative|selection-panel|selection-events)$/, /\/selection-policy$/];
/** Calls for nominations. */
const NOMINATION_CALLS = [/^\/admin\/(nominations|nomination-windows|exemptions)$/];

/** The club's own edit page, offered as "My Club". */
const MY_CLUB = /^\/admin\/clubs\/[^/]+\/edit$/;

const LIMITS: Record<string, RegExp[]> = {
  // Media and marketing: news, events, gallery and communications. Not the competition, selection or money.
  "media-marketing": [...MONEY, ...COMPETITION_RUNNING, ...OFFICIAL_PAY, ...SELECTION, ...NOMINATION_CALLS,
    /^\/admin\/(umpires|technical-officials|credentials|credential-settings|competition-awards|competition-votes|match-votes|teams|training|injuries|incidents|integrity-cases|squads|draft)$/, /\/(official-register|technical-register|officiating-report|match-reports|mentor-reports|competition-panel|competitions|division-teams)$/,
    /^\/admin\/(bulk-import)$/],
  // Association coach: selection and coaching; not the money, publishing, roll-over or official pay.
  "assoc-coach": [...MONEY, ...OFFICIAL_PAY, ...NOMINATION_CALLS, /\/(publishing|season-rollover|venues|venue-calendar|events|website)$/, /^\/admin\/(bulk-import)$/],
  // Association selector: selection; not the money, publishing, roll-over or official pay.
  "assoc-selector": [...MONEY, ...OFFICIAL_PAY, /\/(publishing|season-rollover|venues|venue-calendar|events|website)$/, /^\/admin\/(bulk-import)$/],
  // Association registrar: registrations, members and fees; not selection, running the competition or official pay.
  // Also not coaching (training, draft), awards, ballots, or content (events, shop, website).
  "assoc-registrar": [...SELECTION, ...COMPETITION_RUNNING, ...OFFICIAL_PAY, /\/(match-reports|mentor-reports|officiating-report)$/, /^\/admin\/(squad-availability|team-availability|selection-appeals)$/,
    /^\/admin\/(draft|training|competition-awards|ballots|shop)$/, /\/(events|website)$/],
  // Association committee: governance, so no bulk loading, branding or fee set-up from the menu.
  // It oversees; it does not run the competition, pay officials, select teams, coach or run the website.
  "assoc-committee": [/^\/admin\/(bulk-import)$/, /^\/admin\/configuration\/(club|fees)$/, ...COMPETITION_RUNNING, ...OFFICIAL_PAY,
    /^\/admin\/(draft|training|squads|scorer|selection-panel|selection-events)$/, /\/(events|website)$/],
  // Association competition coordinator: fixtures, draws and results; no money, selection or people admin.
  "assoc-competition": [...MONEY, ...SELECTION, ...NOMINATION_CALLS, /^\/admin\/(bulk-import|credentials|credential-settings|members|players|coaches)$/, /\/(umpire-payments|tournament-official-costs)$/],
  // Club registrar: also the club's treasurer in small clubs, so the books stay; not the registers of discipline and breaches,
  // team selection policy and training (coaches and selectors), or the club's branding and website.
  registrar: [/^\/admin\/(disciplinary-register|privacy-incidents|training)$/, /^\/admin\/clubs\/[^/]+\/selection-policy$/, /^\/admin\/configuration\/club$/],
  // Club team selector: selection and squads. No club edit page (it is denied), no bulk import (every tab is closed
  // to them) and no child-safety incidents; injuries stay because selectors need to know who is unavailable.
  "team-selector": [MY_CLUB, /^\/admin\/(bulk-import|incidents)$/],
  // Officials and volunteers: no training sessions, which are a team's.
  // None of these may open the club's edit page, so My Club would only lead to "access denied".
  // Umpires don't play, so no draft, player pool or selection appeals.
  umpire: [MY_CLUB, /^\/admin\/training$/],
  "technical-official": [MY_CLUB, /^\/admin\/training$/],
  volunteer: [MY_CLUB, /^\/admin\/training$/],
  coach: [MY_CLUB],
  parent: [/^\/admin\/training$/],
  // Team manager: runs the team day to day. Selection policy is for selectors and coaches.
  manager: [MY_CLUB, /^\/admin\/clubs\/[^/]+\/selection-policy$/],
};

/** Roles an item must be hidden for: the one the person is acting as. */
/** Everyone-pages (Get involved) that make no sense for a role. Only these are trimmed from a person's own pages. */
const NOT_FOR_ROLE: Record<string, RegExp[]> = {
  umpire: [/^\/admin\/(my-draft|player-pool|selection-appeals)$/],
  // A parent acts for their children; the player's own draft and nominations are not theirs. Appointments, meetings,
  // duties and pay appear only when the person has some (see menuFacts and officialStatus).
  parent: [/^\/admin\/(my-draft|nominate)$/],
  // A manager does not play or select, so no draft, player pool or selection appeals.
  manager: [/^\/admin\/(my-draft|player-pool|selection-appeals)$/],
  // A volunteer helps on the day; draft, player pool and selection appeals are for players.
  volunteer: [/^\/admin\/(my-draft|player-pool|selection-appeals)$/],
  // Technical officials (timekeepers, scorers) do not play or select either.
  "technical-official": [/^\/admin\/(my-draft|player-pool|selection-appeals)$/],
};

export function limitMenuForRole(items: MenuItem[], role: string): MenuItem[] {
  const rules = LIMITS[role];
  if (!rules) return items;
  const hidden = (it: MenuItem) => rules.some((re) => re.test(pathOf(it.href)));
  const out: MenuItem[] = [];
  for (const it of items) {
    // A person's own pages (My ...) are never trimmed here.
    if (it.section === "personal" || it.section === "participation") {
      if (!NOT_FOR_ROLE[role]?.some((re) => re.test(pathOf(it.href)))) out.push(it);
      continue;
    }
    if (hidden(it)) continue;
    const subs = it.subItems?.filter((s) => !hidden(s));
    out.push(subs && subs.length !== it.subItems?.length ? { ...it, subItems: subs } : it);
  }
  return out;
}

/** The same page listed twice (in two sections): keep the first. Personal and participation lists come first, so a
 *  page listed there is not repeated under finance or selection. */
export function withoutDuplicates(items: MenuItem[]): MenuItem[] {
  const seen = new Set<string>();
  return items.filter((it) => {
    if (!it.href || it.href === "#") return true;
    if (seen.has(it.href)) return false;
    seen.add(it.href);
    return true;
  });
}
