// lib/insights/sitestats.ts
// Site statistics for a club's or association's public site, from daily counts: page views, outbound link clicks,
// sponsor clicks and player profile views. Pure functions; the loader in server.ts fetches the rows.
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const n = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);
export const TOP_PLAYERS = 5;
export const TOP_LIST = 10;

export interface CountRow { ref: string; label: string; count: number }
export interface SponsorRow { label: string; clicks: number; impressions: number; ctrPct: number | null }
export interface PlayerClick { memberId: string; name: string; views: number }
export interface ClubSiteRow { scopeId: string; name: string; pageViews: number; linkClicks: number; sponsorClicks: number; playerViews: number }
export interface SiteStatsReport {
  from: string; to: string;
  totals: { pageViews: number; linkClicks: number; sponsorClicks: number; sponsorImpressions: number; playerViews: number };
  topPages: CountRow[]; topLinks: CountRow[]; sponsors: SponsorRow[];
  topPlayers: PlayerClick[]; playersByDivision: { division: string; players: PlayerClick[] }[];
  byMonth: { month: string; pageViews: number }[]; byClub: ClubSiteRow[]; notes: string[];
}

function tally(rows: Doc[], kind: string, labelOf: (r: Doc) => string): CountRow[] {
  const m = new Map<string, CountRow>();
  for (const r of rows) {
    if (r.kind !== kind) continue;
    const ref = String(r.ref);
    const e = m.get(ref) ?? (m.set(ref, { ref, label: "", count: 0 }), m.get(ref)!);
    e.count += n(r.count); if (!e.label) e.label = labelOf(r);
  }
  return [...m.values()].sort((a, b) => b.count - a.count || a.ref.localeCompare(b.ref));
}

export function siteStatsReport(o: { from: string; to: string; rows: Doc[]; sponsorRows: Doc[]; clubName?: (scopeId: string) => string | null }): SiteStatsReport {
  const rows = o.rows.filter((r) => String(r.day) >= o.from && String(r.day) <= o.to);
  const sp = o.sponsorRows.filter((r) => String(r.day) >= o.from && String(r.day) <= o.to);
  const sum = (kind: string) => rows.filter((r) => r.kind === kind).reduce((s, r) => s + n(r.count), 0);
  const totals = { pageViews: sum("page"), linkClicks: sum("link"), sponsorClicks: sp.reduce((s, r) => s + n(r.clicks), 0), sponsorImpressions: sp.reduce((s, r) => s + n(r.impressions), 0), playerViews: sum("player") };

  const sponsors = new Map<string, SponsorRow>();
  for (const r of sp) { const k = String(r.partnerRef ?? r.label); const e = sponsors.get(k) ?? (sponsors.set(k, { label: String(r.label ?? k), clicks: 0, impressions: 0, ctrPct: null }), sponsors.get(k)!); e.clicks += n(r.clicks); e.impressions += n(r.impressions); }
  const sponsorRows = [...sponsors.values()].map((s) => ({ ...s, ctrPct: pct(s.clicks, s.impressions) })).sort((a, b) => b.clicks - a.clicks || b.impressions - a.impressions);

  const players = tally(rows, "player", (r) => String(r.label ?? r.ref)).map((p) => ({ memberId: p.ref, name: p.label, views: p.count }));
  const divOf = new Map<string, string>();
  for (const r of rows) if (r.kind === "player" && r.division) divOf.set(String(r.ref), String(r.division));
  const byDiv = new Map<string, PlayerClick[]>();
  for (const p of players) { const d = divOf.get(p.memberId) || "No division recorded"; (byDiv.get(d) ?? byDiv.set(d, []).get(d)!).push(p); }
  const playersByDivision = [...byDiv].map(([division, ps]) => ({ division, players: ps.slice(0, TOP_PLAYERS) })).sort((a, b) => a.division.localeCompare(b.division));

  const months = new Map<string, number>();
  for (const r of rows) if (r.kind === "page") { const m = String(r.day).slice(0, 7); months.set(m, (months.get(m) ?? 0) + n(r.count)); }

  const clubs = new Map<string, ClubSiteRow>();
  if (o.clubName) {
    const row = (id: string) => clubs.get(id) ?? (clubs.set(id, { scopeId: id, name: o.clubName!(id) ?? id, pageViews: 0, linkClicks: 0, sponsorClicks: 0, playerViews: 0 }), clubs.get(id)!);
    for (const r of rows) { if (r.scopeType !== "club") continue; const c = row(String(r.scopeId)); if (r.kind === "page") c.pageViews += n(r.count); else if (r.kind === "link") c.linkClicks += n(r.count); else if (r.kind === "player") c.playerViews += n(r.count); }
    for (const r of sp) if (r.scopeType === "club") row(String(r.scopeId)).sponsorClicks += n(r.clicks);
  }
  const notes = ["Counts are daily totals with no visitor identified. Search engines, link previews and monitoring tools are left out.", "Page views and link clicks are counted from when site statistics were switched on."];
  return {
    from: o.from, to: o.to, totals, topPages: tally(rows, "page", (r) => String(r.ref)).slice(0, TOP_LIST), topLinks: tally(rows, "link", (r) => String(r.label || r.ref)).slice(0, TOP_LIST),
    sponsors: sponsorRows, topPlayers: players.slice(0, TOP_PLAYERS), playersByDivision, byMonth: [...months].map(([month, pageViews]) => ({ month, pageViews })).sort((a, b) => a.month.localeCompare(b.month)),
    byClub: [...clubs.values()].sort((a, b) => b.pageViews - a.pageViews), notes,
  };
}
