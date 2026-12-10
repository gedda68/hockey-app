// lib/insights/fairness.ts
// Whether selection is spread fairly: rep squad nominations and selections by club, and the player draft's picks,
// contracts and early releases by club. Pure: the loader fetches the documents. These are signals to look at, not verdicts.
type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any
const pct = (a: number, b: number) => (b > 0 ? Math.round((a / b) * 1000) / 10 : null);

/** A club is flagged when it has put up at least this many players and its share of selections is under half its share of nominations. */
export const MIN_NOMINATED = 5;
export const FLAG_RATIO = 0.5;

export interface RepClubRow { clubId: string; club: string; nominated: number; selected: number; selectionPct: number | null; shareOfNominatedPct: number | null; shareOfSelectedPct: number | null; flagged: boolean }
export interface DraftClubRow { clubId: string; club: string; picks: number; signed: number; released: number; completed: number; tradedIn: number; tradedOut: number }
export interface FairnessReport {
  season: string;
  rep: { windows: number; nominated: number; selected: number; selectionPct: number | null; clubsNominating: number; clubsSelected: number; topClubSharePct: number | null; byClub: RepClubRow[] };
  draft: { drafts: number; pool: number; drafted: number; undrafted: number; declined: number; picksMade: number; pickSpread: number | null; contractsActive: number; contractsReleased: number; contractsCompleted: number; lotteries: number; byClub: DraftClubRow[] };
  notes: string[];
}

export function fairnessReport(o: { season: string; windows: Doc[]; nominations: Doc[]; drafts: Doc[]; entries: Doc[]; contracts: Doc[]; trades: Doc[]; clubName: (id: string) => string }): FairnessReport {
  const winIds = new Set(o.windows.map((w) => String(w.windowId)));
  const noms = o.nominations.filter((n) => winIds.has(String(n.windowId)) && n.status !== "withdrawn" && n.status !== "rejected");
  const isSel = (n: Doc) => n.status === "accepted" && !n.isShadow;
  const club = new Map<string, { nominated: number; selected: number }>();
  for (const n of noms) {
    const id = String(n.clubId ?? ""); if (!id) continue;
    const c = club.get(id) ?? { nominated: 0, selected: 0 };
    c.nominated++; if (isSel(n)) c.selected++; club.set(id, c);
  }
  const totNom = [...club.values()].reduce((s, c) => s + c.nominated, 0), totSel = [...club.values()].reduce((s, c) => s + c.selected, 0);
  const repRows: RepClubRow[] = [...club].map(([id, c]) => {
    const shareN = pct(c.nominated, totNom), shareS = pct(c.selected, totSel);
    const flagged = c.nominated >= MIN_NOMINATED && totSel > 0 && c.selected / totSel < FLAG_RATIO * (c.nominated / totNom);
    return { clubId: id, club: o.clubName(id), nominated: c.nominated, selected: c.selected, selectionPct: pct(c.selected, c.nominated), shareOfNominatedPct: shareN, shareOfSelectedPct: shareS, flagged };
  }).sort((a, b) => b.nominated - a.nominated || a.club.localeCompare(b.club));

  const dc = new Map<string, DraftClubRow>();
  const row = (id: string) => dc.get(id) ?? (dc.set(id, { clubId: id, club: o.clubName(id), picks: 0, signed: 0, released: 0, completed: 0, tradedIn: 0, tradedOut: 0 }), dc.get(id)!);
  let picksMade = 0;
  for (const d of o.drafts) for (const p of (d.picks ?? []) as Doc[]) if (p.memberId && p.ownerClubId) { row(String(p.ownerClubId)).picks++; picksMade++; }
  for (const c of o.contracts) { const r = row(String(c.clubId)); r.signed++; if (c.status === "released") r.released++; if (c.status === "completed") r.completed++; }
  for (const t of o.trades) { if (t.fromClubId) row(String(t.fromClubId)).tradedOut++; if (t.toClubId) row(String(t.toClubId)).tradedIn++; }
  const draftRows = [...dc.values()].sort((a, b) => b.picks - a.picks || a.club.localeCompare(b.club));
  const picks = draftRows.map((r) => r.picks);
  const cnt = (s: string) => o.entries.filter((e) => e.status === s).length;

  const notes = ["Selection rate is accepted, non-shadow squad places divided by nominations, excluding withdrawn and rejected ones.", `A club is flagged when it has at least ${MIN_NOMINATED} nominations and its share of squad places is under half its share of nominations. A flag is a prompt to look, not proof of bias: age group and ability matter.`, "Draft pick spread is the gap between the club with the most picks and the club with the fewest."];
  if (!o.windows.length) notes.unshift("No rep squad windows for this season.");
  return {
    season: o.season,
    rep: { windows: o.windows.length, nominated: totNom, selected: totSel, selectionPct: pct(totSel, totNom), clubsNominating: club.size, clubsSelected: [...club.values()].filter((c) => c.selected).length, topClubSharePct: totSel ? Math.max(...repRows.map((r) => r.shareOfSelectedPct ?? 0)) : null, byClub: repRows },
    draft: {
      drafts: o.drafts.length, pool: o.entries.length, drafted: cnt("drafted"), undrafted: cnt("undrafted"), declined: cnt("declined"), picksMade,
      pickSpread: picks.length ? Math.max(...picks) - Math.min(...picks) : null,
      contractsActive: o.contracts.filter((c) => c.status === "active").length, contractsReleased: o.contracts.filter((c) => c.status === "released").length, contractsCompleted: o.contracts.filter((c) => c.status === "completed").length,
      lotteries: o.drafts.filter((d) => d.lottery).length, byClub: draftRows,
    },
    notes,
  };
}
