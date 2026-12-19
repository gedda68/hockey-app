"use client";

// Reports for one club or association: sales and events, money by purpose, the club league table (associations),
// and member and player counts through the years. Every report can be downloaded, saved to the archive, or put
// in a board-pack workbook for the AGM.

import { askConfirm } from "@/lib/ui/dialogs";
import { groupTabs, INSIGHT_GROUPS } from "@/lib/insights/groups";
import ReportShareLinks from "@/components/admin/ReportShareLinks";
import ReportSchedules from "@/components/admin/ReportSchedules";
import PublicFiguresPanel from "@/components/admin/PublicFiguresPanel";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { toast } from "sonner";
import { Archive, Download, FileSpreadsheet, Loader2, Printer } from "lucide-react";
import PageHeader from "@/components/admin/PageHeader";
import type { MostGamesReport } from "@/lib/insights/mostgames";
import type { FairnessReport } from "@/lib/insights/fairness";
import type { PrivacyClockReport } from "@/lib/insights/privacyClock";
import type { CheckoutReport } from "@/lib/insights/checkouts";
import type { ReminderReport } from "@/lib/insights/reminders";
import type { FinesReport, FineSide } from "@/lib/insights/fines";
import type { ReachReport } from "@/lib/insights/reach";
import type { VolunteerReport } from "@/lib/insights/volunteers";
import type { PlayerLoadReport } from "@/lib/insights/playerload";
import type { TrendsReport } from "@/lib/insights/trends";
import type { SiteStatsReport } from "@/lib/insights/sitestats";
import type { MatchStatsReport } from "@/lib/insights/matchstats";
import type { SalesReport } from "@/lib/insights/sales";
import type { MoneyReport } from "@/lib/insights/money";
import type { ClubRow } from "@/lib/insights/league";
import { FLAG_TEXT } from "@/lib/insights/league";
import type { CountsHistory, Split } from "@/lib/insights/counts";
import { GENDERS } from "@/lib/insights/counts";
import type { CatchmentReport, EngagementReport, FamilyReport, SafetyReport } from "@/lib/insights/community";
import type { ChannelsReport, LapsedPerson, LeavingReport } from "@/lib/insights/journey";
import type { AssocMoneyReport, CompetitionReport, OfficiatingCoverReport } from "@/lib/insights/assoc";
import { COMP_FLAG_TEXT } from "@/lib/insights/assoc";
import type { CashForecast } from "@/lib/insights/cash";
import type { Forecast } from "@/lib/insights/forecast";
import type { OfficialsReport } from "@/lib/insights/officials";
import type { SquadReport } from "@/lib/insights/squads";
import { GROUPS, GROUP_LABEL, STATUS_LABEL, type TargetsReport } from "@/lib/insights/targets";

type Kind = "sales" | "money" | "cash" | "counts" | "targets" | "forecast" | "channels" | "leaving" | "families" | "catchment" | "engagement" | "safety" | "squads" | "officials" | "competition" | "assocmoney" | "officiating" | "league" | "matchstats" | "sitestats" | "playerload" | "trends" | "volunteers" | "checkouts" | "reach" | "privacyclock" | "fairness" | "mostgames" | "reminders" | "fines";
type League = { season: string; minSquad: number; rows: ClubRow[]; summary: Record<string, number> };
type Money = MoneyReport & { budget: { incomeCents: number; expenseCents: number } };
interface Snap { snapshotId: string; kind: Kind; title: string; label: string; createdAt: string; auto: boolean; organisation: string; params: { year: number; season: string } }

const LABEL: Record<Kind, string> = { sales: "Sales and events", money: "Money by purpose", cash: "90-day cash", counts: "Members and players", targets: "Growth targets", forecast: "Age forecast", channels: "Registration channels", leaving: "Who did not come back", families: "Family groups", catchment: "Where members live", engagement: "Engagement", safety: "Safety and injuries", squads: "Squad health", officials: "Officials", competition: "Competition health", assocmoney: "Association money", officiating: "Umpire cover", league: "Club league table", matchstats: "Match statistics", sitestats: "Site statistics", playerload: "Games per player", trends: "Ladder and scoring trends", volunteers: "Volunteer shifts and hours", checkouts: "Online checkouts", reminders: "Overdue reminders", fines: "Fines and reminders", reach: "Notification reach", privacyclock: "Privacy deadlines", fairness: "Selection fairness", mostgames: "Most games in a year" };
const card = "rounded-2xl border-2 border-slate-100 bg-white p-5";
const th = "px-2 py-2 text-left text-xs font-black uppercase tracking-wide text-slate-500";
const td = "px-2 py-2 text-sm text-slate-800";
const inputCls = "rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-semibold text-slate-800";
const money = (c: number | null | undefined) => (c == null ? "–" : `${c < 0 ? "-" : ""}$${(Math.abs(c) / 100).toLocaleString("en-AU", { minimumFractionDigits: 0, maximumFractionDigits: 0 })}`);
const money2 = (c: number) => `$${(c / 100).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (iso: string) => new Date(iso).toLocaleString("en-AU", { dateStyle: "medium", timeStyle: "short" });
const defaultYear = () => { const n = new Date(); return n.getMonth() >= 6 ? n.getFullYear() + 1 : n.getFullYear(); };

async function call(url: string, method = "GET", body?: unknown) {
  const r = await fetch(url, { method, credentials: "include", headers: { "Content-Type": "application/json" }, body: body ? JSON.stringify(body) : undefined });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error || "Something went wrong");
  return d;
}

function Tile({ label, value, note, tone }: { label: string; value: string; note?: string; tone?: "bad" | "good" }) {
  return (
    <div className={`${card} !p-4`}>
      <div className="text-xs font-black uppercase tracking-wide text-slate-500">{label}</div>
      <div className={`mt-1 text-2xl font-black ${tone === "bad" ? "text-red-700" : tone === "good" ? "text-emerald-700" : "text-slate-900"}`}>{value}</div>
      {note && <div className="mt-0.5 text-xs font-semibold text-slate-500">{note}</div>}
    </div>
  );
}

function Bar({ pct, label }: { pct: number; label: string }) {
  return (
    <div className="flex items-center gap-2" role="img" aria-label={`${label}: ${pct}%`}>
      <div className="h-2.5 w-40 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-teal-500" style={{ width: `${Math.min(100, pct)}%` }} /></div>
      <span className="w-12 text-right text-xs font-bold text-slate-600">{pct}%</span>
    </div>
  );
}

function Table({ head, rows, empty }: { head: string[]; rows: (string | number | React.ReactNode)[][]; empty?: string }) {
  if (!rows.length) return <p className="py-3 text-sm text-slate-500">{empty ?? "Nothing to show yet."}</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[480px]">
        <thead><tr>{head.map((h, i) => <th key={i} className={`${th} ${i > 0 ? "text-right" : ""}`}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={i} className="border-t border-slate-100">{r.map((c, j) => <td key={j} className={`${td} ${j > 0 ? "text-right" : "font-semibold"}`}>{c}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

function SalesView({ d }: { d: SalesReport }) {
  const t = d.totals;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Tile label="Sales" value={money(t.grossCents)} note={`${t.orders} paid orders`} />
        <Tile label="Items sold" value={String(t.items)} />
        <Tile label="Average order" value={money(t.averageOrderCents)} />
        <Tile label="Awaiting payment" value={money(t.pendingCents)} note={`${t.pendingOrders} orders`} tone={t.pendingOrders ? "bad" : undefined} />
        <Tile label="Refunded" value={money(t.refundedCents)} note={`${t.refundedOrders} orders`} />
      </div>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">By product</h3>
        <Table head={["Product", "Sold", "Sales", "Members", "Public", "Price types"]} rows={d.byProduct.map((p) => [p.name, p.qty, money2(p.grossCents), p.memberQty, p.publicQty, p.tiers.map((x) => `${x.label} ${x.qty}`).join(", ")])} empty="No sales in this period." /></section>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">Stock{d.stock.some((s) => s.low) ? " (running low first)" : ""}</h3>
        <Table head={["Product", "Option", "Sold", "Left"]} rows={d.stock.map((s) => [s.product, s.variant, s.sold, s.remaining == null ? "no limit" : <span key="r" className={s.low ? "font-black text-red-700" : ""}>{s.remaining}</span>])} empty="No stock limits set." /></section>
      <div className="grid gap-5 md:grid-cols-2">
        <section className={card}><h3 className="mb-2 font-black text-slate-800">How people paid</h3>
          <Table head={["Method", "Orders", "Sales", "Share"]} rows={d.payMix.map((p) => [p.method, p.orders, money2(p.grossCents), <Bar key="b" pct={p.sharePct} label={p.method} />])} empty="No paid orders." /></section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">By month</h3>
          <Table head={["Month", "Orders", "Sales"]} rows={d.byMonth.map((m) => [m.month, m.orders, money2(m.grossCents)])} empty="No sales in this period." /></section>
      </div>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">Event turnout</h3>
        <Table head={["Event", "Date", "Tickets", "In", "No-show", "Unpaid", "Turnout"]} rows={d.events.map((e) => [e.name, e.eventDate?.slice(0, 10) ?? "", e.sold, e.checkedIn, e.noShows, e.unpaid, e.turnoutPct == null ? "not yet" : `${e.turnoutPct}%`])} empty="No event tickets in this period." /></section>
    </div>
  );
}

function MoneyView({ d }: { d: Money }) {
  const p = d.perPlayer;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Income" value={money(d.incomeCents)} note={d.budget.incomeCents ? `budget ${money(d.budget.incomeCents)}` : undefined} />
        <Tile label="Costs" value={money(d.expenseCents)} note={d.budget.expenseCents ? `budget ${money(d.budget.expenseCents)}` : undefined} />
        <Tile label="Result" value={money(d.resultCents)} tone={d.resultCents < 0 ? "bad" : "good"} />
        <Tile label="Largest source" value={`${d.topSourcePct}%`} note={d.topSourcePct > 60 ? "leans on one source" : "of income"} tone={d.topSourcePct > 60 ? "bad" : undefined} />
      </div>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">What funds the organisation</h3>
        <Table head={["Purpose", "Income", "Share"]} rows={d.incomeByPurpose.map((s) => [s.label, money2(s.cents), <Bar key="b" pct={s.sharePct} label={s.label} />])} empty="No income recorded for this year." /></section>
      <section className={card}><h3 className="mb-1 font-black text-slate-800">Cost per player</h3>
        {p.players === 0 ? <p className="text-sm text-slate-500">No registered players for this season, so per-player figures can&apos;t be worked out.</p> : (
          <>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
              <Tile label="Players" value={String(p.players)} note={`${p.teams} teams`} />
              <Tile label="Income per player" value={money(p.incomeCents)} />
              <Tile label="Cost per player" value={money(p.costCents)} />
              <Tile label="Result per player" value={money(p.resultCents)} tone={(p.resultCents ?? 0) < 0 ? "bad" : "good"} />
              <Tile label="Cost per team" value={money(p.costPerTeamCents)} />
            </div>
            {d.feesCoverCostPct != null && <p className="mt-3 text-sm font-semibold text-slate-700">Fees collected per player cover {d.feesCoverCostPct}% of the cost of playing{d.feesCoverCostPct < 100 ? `; the rest comes from other income.` : "."}</p>}
            {!d.teamCosts && <p className="mt-1 text-xs text-slate-500">Tag costs by team in the books (club books, add an expense, choose the team) to see cost per grade.</p>}
          </>
        )}
      </section>
      {d.teamCosts && d.teamCosts.rows.length > 0 && (
        <section className={card}>
          <h3 className="mb-2 font-black text-slate-800">Cost per team</h3>
          <Table head={["Team", "Players", "Tagged to team", "Share of club costs", "Total cost", "Cost per player", "Est. fees", "Result"]} rows={d.teamCosts.rows.map((t) => [t.name, t.players, money(t.taggedCents), money(t.sharedCents), money(t.totalCents), money(t.costPerPlayerCents), money(t.feeIncomeCents), t.resultCents == null ? "–" : <span key="r" className={t.resultCents < 0 ? "font-bold text-red-700" : "font-bold text-emerald-700"}>{money(t.resultCents)}</span>])} empty="" />
          <p className="mt-2 text-xs text-slate-500">{money(d.teamCosts.taggedCents)} of costs are tagged to a team and {money(d.teamCosts.untaggedCents)} is shared by players. {d.teamCosts.notes.join(" ")}</p>
        </section>
      )}
      <div className="grid gap-5 md:grid-cols-2">
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Income by category</h3><Table head={["Category", "$", "Share"]} rows={d.income.map((s) => [s.label, money2(s.cents), `${s.sharePct}%`])} /></section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Costs by category</h3><Table head={["Category", "$", "Share"]} rows={d.expenses.map((s) => [s.label, money2(s.cents), `${s.sharePct}%`])} /></section>
      </div>
    </div>
  );
}

const TIER_STYLE = { healthy: "bg-emerald-50 text-emerald-800", watch: "bg-amber-50 text-amber-800", "needs-support": "bg-red-50 text-red-800" } as const;
function LeagueView({ d }: { d: League }) {
  const [tier, setTier] = useState("all");
  const s = d.summary;
  const rows = d.rows.filter((r) => tier === "all" || r.tier === tier);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Tile label="Clubs" value={String(s.clubs)} note={`${s.members} members`} />
        <Tile label="Needs support" value={String(s.needsSupport)} tone={s.needsSupport ? "bad" : undefined} />
        <Tile label="Watch" value={String(s.watch)} />
        <Tile label="Short squads" value={String(s.shortSquads)} note={`under ${d.minSquad} players`} />
        <Tile label="Shrinking" value={String(s.shrinking)} note="down 10% or more" />
      </div>
      <section className={card}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <h3 className="font-black text-slate-800">Clubs, healthiest first</h3>
          <select aria-label="Show" className={inputCls} value={tier} onChange={(e) => setTier(e.target.value)}><option value="all">All clubs</option><option value="needs-support">Needs support</option><option value="watch">Watch</option><option value="healthy">Healthy</option></select>
        </div>
        <Table head={["Club", "Score", "Members", "Change", "Teams", "Coaches", "Umpires", "Fees paid", "Gaps"]}
          rows={rows.map((r) => [
            <span key="n"><span className="mr-2 text-slate-400">{r.rank}</span>{r.name}</span>,
            <span key="s" className={`rounded-full px-2 py-0.5 text-xs font-black ${TIER_STYLE[r.tier]}`}>{r.score}</span>,
            r.members, r.changePct == null ? "–" : `${r.changePct > 0 ? "+" : ""}${r.changePct}%`, `${r.teams}${r.teamsUnderMinimum ? ` (${r.teamsUnderMinimum} short)` : ""}`,
            `${r.coaches} (${r.coachesAccredited} accredited)`, r.umpires, r.collectedPct == null ? "–" : `${r.collectedPct}%`,
            <span key="g" className="block max-w-[260px] text-left text-xs font-semibold text-slate-600">{r.flags.length ? r.flags.map((f) => FLAG_TEXT[f]).join("; ") : "None"}</span>,
          ])} empty="No clubs match." />
        <p className="mt-2 text-xs text-slate-500">Score starts at 100 and loses points for each gap: no coach, short squads, unpaid fees, no teams, shrinking, no umpire or first-aider.</p>
      </section>
    </div>
  );
}

function SplitTable({ s }: { s: Split }) {
  return <span>{s.total}</span>;
}
function CountsView({ d }: { d: CountsHistory }) {
  const [cohort, setCohort] = useState<"members" | "players">("players");
  const seasons = [...d.seasons].reverse();
  const [season, setSeason] = useState<string>("");
  const cur = d.seasons.find((x) => x.season === (season || d.seasons.at(-1)?.season)) ?? d.seasons.at(-1);
  if (!cur) return <section className={card}><p className="text-sm text-slate-500">No registrations on record yet.</p></section>;
  const sp = cur[cohort];
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap gap-2">
        <select aria-label="Group" className={inputCls} value={cohort} onChange={(e) => setCohort(e.target.value as "members" | "players")}><option value="players">Players</option><option value="members">All members (any role)</option></select>
        <select aria-label="Season for the age table" className={inputCls} value={cur.season} onChange={(e) => setSeason(e.target.value)}>{seasons.map((x) => <option key={x.season}>{x.season}</option>)}</select>
      </div>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">Every season, by gender</h3>
        <Table head={["Season", ...GENDERS.filter((g) => d.seasons.some((s) => s[cohort].byGender[g])), "Total", "Change"]}
          rows={seasons.map((s, i) => { const prev = seasons[i + 1]?.[cohort].total; const t = s[cohort]; return [s.season, ...GENDERS.filter((g) => d.seasons.some((x) => x[cohort].byGender[g])).map((g) => t.byGender[g]), <b key="t"><SplitTable s={t} /></b>, prev ? `${t.total >= prev ? "+" : ""}${Math.round(((t.total - prev) / prev) * 1000) / 10}%` : "–"]; })} />
      </section>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">{cur.season}: age group by gender</h3>
        <Table head={["Age group", ...GENDERS.filter((g) => sp.byGender[g]), "Total"]}
          rows={[...d.ageGroups.filter((a) => sp.byGenderAge[a]).map((a) => [a, ...GENDERS.filter((g) => sp.byGender[g]).map((g) => sp.byGenderAge[a][g]), sp.byAge[a]]), ["All ages", ...GENDERS.filter((g) => sp.byGender[g]).map((g) => sp.byGender[g]), sp.total]]} />
      </section>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">Age groups through the years</h3>
        <Table head={["Age group", ...d.seasons.map((s) => s.season)]} rows={d.ageGroups.map((a) => [a, ...d.seasons.map((s) => s[cohort].byAge[a] ?? 0)])} />
      </section>
    </div>
  );
}

function CashView({ d }: { d: CashForecast }) {
  const a = d.assumptions;
  const max = Math.max(1, ...d.weeks.map((w) => Math.max(w.inflowCents, w.outflowCents)));
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Money in, 13 weeks" value={money(d.totals.inflowCents)} />
        <Tile label="Money out" value={money(d.totals.outflowCents)} />
        <Tile label="Net" value={money(d.totals.netCents)} tone={d.totals.netCents < 0 ? "bad" : "good"} />
        <Tile label="Overdue now" value={money(a.overdueCents)} note={`collected at ${a.collectRatePct}%`} tone={a.overdueCents ? "bad" : undefined} />
      </div>
      {d.firstShortfallWeek && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-bold text-red-800">The bank balance goes below zero in the week starting {d.firstShortfallWeek}. Lowest point: {money(d.lowestBalanceCents)}.</p>}
      <section className={card}>
        <Table head={["Week starting", "Money in", "Money out", "Net", "Running net", ...(a.openingCents != null ? ["Bank balance"] : [])]}
          rows={d.weeks.map((w) => [w.weekStart,
            <span key="i" className="flex items-center gap-2">{money(w.inflowCents)}<span className="h-2 rounded bg-emerald-500" style={{ width: `${Math.round((w.inflowCents / max) * 80)}px` }} aria-hidden /></span>,
            <span key="o" className="flex items-center gap-2">{money(w.outflowCents)}<span className="h-2 rounded bg-slate-400" style={{ width: `${Math.round((w.outflowCents / max) * 80)}px` }} aria-hidden /></span>,
            money(w.netCents), money(w.cumulativeCents), ...(a.openingCents != null ? [<span key="b" className={w.low ? "font-black text-red-700" : ""}>{money(w.balanceCents)}{w.low ? " (short)" : ""}</span>] : [])])} />
        <ul className="mt-3 list-disc pl-5 text-xs text-slate-500">{d.notes.map((n) => <li key={n}>{n}</li>)}</ul>
      </section>
    </div>
  );
}

const STATUS_STYLE: Record<string, string> = { baseline: "bg-slate-100 text-slate-700", below: "bg-red-100 text-red-800", target: "bg-emerald-100 text-emerald-800", above: "bg-teal-100 text-teal-800", stretch: "bg-violet-100 text-violet-800" };
function TargetsView({ d, onLock, onClear, busy }: { d: TargetsReport; onLock?: () => void; onClear?: () => void; busy?: boolean }) {
  return (
    <div className="space-y-5">
      <section className={card}>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-slate-700">Starting point: season {d.baselineSeason}{d.baselineLocked ? "" : " (the season shown; lock it in to keep it fixed)"}. Targets grow a year at a time: target +3%, above target +5%, stretch +10%.</p>
          {onLock && <div className="flex gap-2 print:hidden"><button disabled={busy} onClick={onLock} className="rounded-xl bg-slate-900 px-3 py-2 text-sm font-black text-white disabled:opacity-50">Use season {d.season} as the starting point</button>{d.baselineLocked && <button disabled={busy} onClick={onClear} className="rounded-xl border-2 border-slate-200 px-3 py-2 text-sm font-black text-slate-700">Clear</button>}</div>}
        </div>
        <Table head={["Group", "Starting point", `Now (${d.season})`, "Change", "Target", "Above target", "Stretch", "Status", "Still needed for target"]}
          rows={d.lines.map((l) => [l.label, l.baseline, <b key="a">{l.actual}</b>, l.changePct == null ? "–" : `${l.changePct > 0 ? "+" : ""}${l.changePct}%`, l.target, l.above, l.stretch, <span key="s" className={`rounded-full px-2 py-0.5 text-xs font-black ${STATUS_STYLE[l.status]}`}>{STATUS_LABEL[l.status]}</span>, l.toTarget])} />
      </section>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">The next seasons</h3>
        <Table head={["Season", "Level", ...GROUPS.map((g) => GROUP_LABEL[g])]} rows={d.future.flatMap((f) => [[f.season, "Target", ...GROUPS.map((g) => f.target[g])], ["", "Above target", ...GROUPS.map((g) => f.above[g])], ["", "Stretch", ...GROUPS.map((g) => f.stretch[g])]])} /></section>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">Players each season</h3>
        <Table head={["Season", ...GROUPS.map((g) => GROUP_LABEL[g])]} rows={[...d.history].reverse().map((h) => [h.season, ...GROUPS.map((g) => h.counts[g])])} /></section>
    </div>
  );
}

function ForecastView({ d }: { d: Forecast }) {
  const all = [d.current, ...d.seasons];
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Players now" value={String(d.current.total)} />
        <Tile label={`Players ${d.seasons.at(-1)?.season ?? ""}`} value={String(d.seasons.at(-1)?.total ?? 0)} />
        <Tile label="Come back each year" value={`${d.retention}%`} />
        <Tile label="New players a year" value={String(d.newPerYear)} />
      </div>
      {d.gaps.length > 0 && <p role="alert" className="rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-900">Gaps coming: {d.gaps.map((g) => `${g.ageGroup} falls ${g.lossPct}% (${g.now} to ${g.later})`).join("; ")}.</p>}
      <section className={card}>
        <Table head={["Age group", `${d.current.season} (now)`, ...d.seasons.map((s) => s.season)]} rows={[...d.ageGroups.map((a) => [a, ...all.map((s) => s.byAge[a] ?? 0)]), [<b key="t">All ages</b>, ...all.map((s) => <b key={s.season}>{s.total}</b>)]]} />
        <ul className="mt-3 list-disc pl-5 text-xs text-slate-500">{d.assumptions.map((n) => <li key={n}>{n}</li>)}</ul>
      </section>
    </div>
  );
}

const SQUAD_STYLE: Record<string, string> = { empty: "bg-red-100 text-red-800", short: "bg-red-100 text-red-800", tight: "bg-amber-100 text-amber-800", ok: "bg-emerald-100 text-emerald-800" };
function SquadsView({ d }: { d: SquadReport }) {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Teams" value={String(d.summary.teams)} />
        <Tile label="Short" value={String(d.summary.short)} note={`under ${d.minSquad} players`} tone={d.summary.short ? "bad" : undefined} />
        <Tile label="Tight" value={String(d.summary.tight)} note="one or two spare" />
        <Tile label="Players needed" value={String(d.summary.playersNeeded)} />
      </div>
      <section className={card}><Table head={["Club", "Team", "Grade", "Players", "Short by", "Status"]} rows={d.rows.map((r) => [r.club, r.team, r.grade, r.players, r.short || "", <span key="s" className={`rounded-full px-2 py-0.5 text-xs font-black ${SQUAD_STYLE[r.status]}`}>{r.status}</span>])} empty="No rosters for this season yet." /></section>
    </div>
  );
}

function OfficialsView({ d }: { d: OfficialsReport }) {
  const c = d.counts;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-3">
        <Tile label="Coaches" value={String(c.coaches)} note={`${c.coachesAccredited} accredited`} />
        <Tile label="Umpires" value={String(c.umpires)} note={`${c.umpiresWithLevel} with a verified level`} />
        <Tile label="First-aiders" value={String(c.firstAiders)} note={`${c.childSafety} child-safety inductions`} />
      </div>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">Expiring in the next 90 days</h3>
        <Table head={["Name", "Credential", "Expires", "Days left"]} rows={d.expiring.map((e) => [e.name, e.what, e.expiresOn, <span key="d" className={e.daysLeft <= 30 ? "font-black text-red-700" : ""}>{e.daysLeft}</span>])} empty="Nothing expires in the next 90 days." /></section>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">Already expired</h3>
        <Table head={["Name", "Credential", "Expired"]} rows={d.expired.map((e) => [e.name, e.what, e.expiresOn])} empty="None." /></section>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">Accreditation levels</h3>
        <Table head={["Kind", "Level", "People"]} rows={d.byLevel.map((l) => [l.kind, l.level, l.count])} empty="No verified accreditations yet." /></section>
    </div>
  );
}

const kindUsesOpening = (k: string) => k === "cash";

function FamiliesView({ d }: { d: FamilyReport }) {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Family groups" value={String(d.familyGroups)} note={`${d.peopleInFamilies} people (${d.peopleInFamiliesPct}%)`} />
        <Tile label="Families with 2+ players" value={String(d.multiPlayerFamilies)} note={`${d.threePlusPlayerFamilies} with 3 or more`} />
        <Tile label="Juniors with no family link" value={String(d.juniorsWithoutFamilyLink)} note={`${d.juniorsWithoutFamilyLinkPct}% of ${d.juniorPlayers} juniors`} tone={d.juniorsWithoutFamilyLink ? "bad" : undefined} />
        <Tile label="Relatives not registered" value={String(d.linkedNotRegistered)} note="linked to a registered person" />
      </div>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">Registered people in each family group</h3>
        <Table head={["People in the group", "Families"]} rows={d.sizes.map((x) => [x.size, x.families])} />
        <ul className="mt-3 list-disc pl-5 text-xs text-slate-500">{d.notes.map((n) => <li key={n}>{n}</li>)}</ul></section>
    </div>
  );
}

function CatchmentView({ d }: { d: CatchmentReport }) {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Members" value={String(d.total)} />
        <Tile label="With an address" value={String(d.withAddress)} />
        <Tile label="No address" value={String(d.noAddress)} tone={d.noAddress ? "bad" : undefined} />
        <Tile label="Postcodes" value={String(d.areas)} />
      </div>
      <section className={card}>
        <Table head={["Postcode", "Suburb", "Members", "Players", "Juniors", "Share", "Last season", "Change"]}
          rows={[...d.rows.map((r) => [r.postcode, r.suburb, r.members, r.players, r.juniors, <Bar key="b" pct={r.sharePct} label={r.postcode} />, r.previous ?? "–", r.changePct == null ? "–" : `${r.changePct > 0 ? "+" : ""}${r.changePct}%`]), ...(d.smallAreas.areas ? [["Small areas", `${d.smallAreas.areas} postcodes`, d.smallAreas.members, "", "", "", "", ""]] : [])]} empty="No addresses on record." />
        <ul className="mt-3 list-disc pl-5 text-xs text-slate-500">{d.notes.map((n) => <li key={n}>{n}</li>)}</ul>
      </section>
    </div>
  );
}

function SafetyView({ d }: { d: SafetyReport }) {
  const list = (l: { label: string; count: number }[], empty: string) => <Table head={["", "Count"]} rows={l.map((x) => [x.label, x.count])} empty={empty} />;
  const ch = (c: number | null) => (c == null ? "no earlier figure" : `${c > 0 ? "+" : ""}${c}% on last year`);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Incident reports" value={String(d.incidents.total)} note={ch(d.incidents.changePct)} />
        <Tile label="Open" value={String(d.incidents.open)} note={`${d.incidents.openOver30Days} over 30 days, ${d.incidents.highOpen} high severity`} tone={d.incidents.openOver30Days || d.incidents.highOpen ? "bad" : undefined} />
        <Tile label="Injuries" value={String(d.injuries.total)} note={ch(d.injuries.changePct)} />
        <Tile label="Per 100 players" value={d.injuries.per100Players == null ? "–" : String(d.injuries.per100Players)} note={`${d.injuries.active} not yet cleared`} />
      </div>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">By month</h3><Table head={["Month", "Incidents", "Injuries"]} rows={d.months.map((m) => [m.month, m.incidents, m.injuries])} /></section>
      <div className="grid gap-5 md:grid-cols-2">
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Incidents by category</h3>{list(d.incidents.byCategory, "None reported.")}</section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Incidents by status</h3>{list(d.incidents.byStatus, "None reported.")}</section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Injuries by body part</h3>{list(d.injuries.byBodyPart, "None recorded.")}</section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Injuries by severity</h3>{list(d.injuries.bySeverity, "None recorded.")}</section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Injuries by team</h3><Table head={["Team", "Injuries", "Not cleared", "Moderate or worse"]} rows={d.byTeam.map((x) => [x.team, x.injuries, x.active, x.moderateOrWorse])} empty="No injuries recorded against a team." />{d.injuriesWithoutTeam > 0 && <p className="mt-2 text-xs text-slate-500">{d.injuriesWithoutTeam} injuries were not recorded against a team.</p>}</section>
      </div>
      <ul className="list-disc pl-5 text-xs text-slate-500">{d.notes.map((n) => <li key={n}>{n}</li>)}</ul>
    </div>
  );
}

function EngagementView({ d }: { d: EngagementReport }) {
  const p = (v: number | null) => (v == null ? "–" : `${v}%`);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="First-season people" value={String(d.newcomers)} note={`${d.newcomersPct}% of ${d.registered}`} />
        <Tile label="Volunteers" value={String(d.volunteers)} note={`${d.volunteersPct}%; ${d.playersWhoAlsoHelp} also play`} />
        <Tile label="Training attendance" value={p(d.training.attendancePct)} note={`${d.training.withAttendance} of ${d.training.sessions} sessions marked`} />
        <Tile label="Availability answered" value={p(d.availability.responsePct)} note={`${d.availability.answered} of ${d.availability.invites}; ${p(d.availability.inPct)} said in`} />
      </div>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">Training by month</h3><Table head={["Month", "Sessions", "Attendance"]} rows={d.training.byMonth.map((m) => [m.month, m.sessions, p(m.attendancePct)])} empty="No training sessions recorded." />
        <ul className="mt-3 list-disc pl-5 text-xs text-slate-500">{d.notes.map((n) => <li key={n}>{n}</li>)}</ul></section>
    </div>
  );
}

function CompetitionView({ d }: { d: CompetitionReport }) {
  const t = d.totals; const p = (v: number | null, suf = "") => (v == null ? "–" : `${v}${suf}`);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Tile label="Games" value={String(t.fixtures)} note={`${t.played} played, ${t.remaining} to play`} />
        <Tile label="Forfeits" value={String(t.forfeits)} tone={t.forfeits ? "bad" : undefined} />
        <Tile label="Postponed" value={String(t.postponed)} />
        <Tile label="Late or waiting results" value={String(t.lateApprovals)} tone={t.lateApprovals ? "bad" : undefined} note={`${t.awaitingApproval} awaiting approval`} />
        <Tile label="Average margin" value={p(t.avgMargin)} note={`${p(t.goalsPerGame)} goals a game`} />
      </div>
      <section className={card}>
        <Table head={["Competition", "Games", "Played", "Postponed", "Forfeits", "No date", "Past date", "Late", "Goals/game", "Margin", "Blowouts", "Cards/game", "Flags"]}
          rows={d.rows.map((r) => [r.name, r.fixtures, r.played, r.postponed, r.forfeits, r.unscheduled, r.overdue, r.lateApprovals, p(r.goalsPerGame), p(r.avgMargin), p(r.blowoutPct, "%"), p(r.cardsPerGame), <span key="f" className="block max-w-[240px] text-xs font-semibold text-slate-600">{r.flags.length ? r.flags.map((f) => COMP_FLAG_TEXT[f]).join("; ") : "None"}</span>])} empty="No games for this season." />
        <ul className="mt-3 list-disc pl-5 text-xs text-slate-500">{d.notes.map((n) => <li key={n}>{n}</li>)}</ul>
      </section>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">By round</h3><Table head={["Round", "Played", "Postponed", "Forfeits"]} rows={d.byRound.map((r) => [r.round, r.played, r.postponed, r.forfeits])} empty="No rounds yet." /></section>
    </div>
  );
}

function MostGamesView({ d }: { d: MostGamesReport }) {
  const t = d.totals, pv = d.previous; const chg = (v: number | null) => (v == null ? "" : `${v > 0 ? "+" : ""}${v}% on ${pv?.year}`);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label={`Games played ${t.year}`} value={String(t.matches)} note={chg(d.change.matches)} />
        <Tile label="Players" value={String(t.players)} note={chg(d.change.players)} />
        <Tile label="Player appearances" value={String(t.appearances)} note={chg(d.change.appearances)} />
        <Tile label="Average games each" value={t.avgPerPlayer == null ? "–" : String(t.avgPerPlayer)} note={`most: ${t.mostGames}`} />
      </div>
      <section className={card}>
        <h3 className="mb-2 font-black text-slate-800">Top 25 members by games played in {d.year}</h3>
        <Table head={["#", "Member", "Games", "Share of games", "Teams", "Club"]} rows={d.top.map((x) => [x.rank, x.name, x.games, x.share == null ? "–" : `${x.share}%`, x.teams.join(", "), x.clubs.join(", ")])} empty="No completed games with line-ups for this year." />
      </section>
      {pv && (
        <section className={card}>
          <h3 className="mb-2 font-black text-slate-800">Year totals</h3>
          <Table head={["Year", "Games played", "Players", "Player appearances", "Average each", "Most by one player"]} rows={[[t.year, t.matches, t.players, t.appearances, t.avgPerPlayer ?? "–", t.mostGames], [pv.year, pv.matches, pv.players, pv.appearances, pv.avgPerPlayer ?? "–", pv.mostGames]]} empty="" />
        </section>
      )}
      <ul className="list-disc pl-5 text-xs text-slate-500">{d.notes.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
  );
}

function FairnessView({ d }: { d: FairnessReport }) {
  const p = (v: number | null, suf = "") => (v == null ? "–" : `${v}${suf}`);
  const r = d.rep, t = d.draft; const flagged = r.byClub.filter((c) => c.flagged).length;
  return (
    <div className="space-y-5">
      <h3 className="font-black text-slate-800">Representative squads</h3>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Tile label="Squad windows" value={String(r.windows)} />
        <Tile label="Nominated" value={String(r.nominated)} note={`${r.clubsNominating} clubs`} />
        <Tile label="Selected" value={String(r.selected)} note={`${p(r.selectionPct, "%")} of nominated`} />
        <Tile label="Clubs with a player selected" value={`${r.clubsSelected} of ${r.clubsNominating}`} />
        <Tile label="Largest club share" value={p(r.topClubSharePct, "%")} note="of squad places" tone={flagged ? "bad" : undefined} />
      </div>
      <section className={card}><Table head={["Club", "Nominated", "Selected", "Selection rate", "Share of nominations", "Share of places", ""]} rows={r.byClub.map((c) => [c.club, c.nominated, c.selected, p(c.selectionPct, "%"), p(c.shareOfNominatedPct, "%"), p(c.shareOfSelectedPct, "%"), c.flagged ? "Look into" : ""])} empty="No rep nominations for this season." /></section>
      <h3 className="font-black text-slate-800">Player draft</h3>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Tile label="In the pool" value={String(t.pool)} note={`${t.drafts} draft${t.drafts === 1 ? "" : "s"}`} />
        <Tile label="Drafted" value={String(t.drafted)} note={`${t.undrafted} not drafted, ${t.declined} declined`} />
        <Tile label="Pick spread" value={p(t.pickSpread)} note="most minus fewest picks" tone={t.pickSpread != null && t.pickSpread > 2 ? "bad" : undefined} />
        <Tile label="Contracts" value={String(t.contractsActive)} note={`${t.contractsCompleted} completed`} />
        <Tile label="Released early" value={String(t.contractsReleased)} tone={t.contractsReleased ? "bad" : undefined} />
      </div>
      <section className={card}><Table head={["Club", "Picks made", "Signed", "Released early", "Completed", "Traded in", "Traded out"]} rows={t.byClub.map((c) => [c.club, c.picks, c.signed, c.released, c.completed, c.tradedIn, c.tradedOut])} empty="No draft this season." /></section>
      <ul className="list-disc pl-5 text-xs text-slate-500">{d.notes.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
  );
}

function PrivacyClockView({ d }: { d: PrivacyClockReport }) {
  const t = d.totals; const p = (v: number | null, suf = "") => (v == null ? "–" : `${v}${suf}`);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Tile label="Open requests" value={String(t.open)} note={`${t.received} received this period`} />
        <Tile label="Overdue" value={String(t.overdue)} tone={t.overdue ? "bad" : undefined} />
        <Tile label="Due within 7 days" value={String(t.dueSoon)} tone={t.dueSoon ? "bad" : undefined} />
        <Tile label="Closed on time" value={p(t.onTimePct, "%")} note={`${t.closedInPeriod} closed`} tone={t.onTimePct != null && t.onTimePct < 100 ? "bad" : undefined} />
        <Tile label="Average days" value={p(t.avgDaysToClose)} note={`${t.extended} extended, ${t.refused} refused`} />
      </div>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">Open requests, most urgent first</h3><Table head={["Reference", "Type", "Received", "Due", "Days left", "Status", "Identity"]} rows={d.open.map((r) => [r.requestId, r.type, r.receivedAt.slice(0, 10), r.dueAt.slice(0, 10), r.daysLeft, r.state === "overdue" ? "Overdue" : r.state === "due_soon" ? "Due soon" : "On track", r.identityChecked ? "Checked" : "Not checked"])} empty="No open requests." /></section>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className={card}><h3 className="mb-2 font-black text-slate-800">By type</h3><Table head={["Type", "Received", "Closed", "On time", "Average days"]} rows={d.byType.map((x) => [x.type, x.received, x.closed, p(x.onTimePct, "%"), p(x.avgDays)])} empty="No requests in this period." /></section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Reasons for refusing</h3><Table head={["Ground", "Count"]} rows={d.refusals.map((x) => [x.ground, x.count])} empty="None refused." /></section>
      </div>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">Data breaches still open ({d.breaches.open}, {d.breaches.overdue} overdue)</h3><Table head={["Reference", "Title", "Aware", "Next step", "Due"]} rows={d.breaches.rows.map((b) => [b.incidentId, b.title, b.becameAwareAt.slice(0, 10), b.next, b.dueAt ? `${b.dueAt.slice(0, 10)}${b.overdue ? " (overdue)" : ""}` : "–"])} empty="No open breaches." /></section>
      <ul className="list-disc pl-5 text-xs text-slate-500">{d.notes.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
  );
}

function CheckoutsView({ d }: { d: CheckoutReport }) {
  const t = d.totals; const p = (v: number | null, suf = "") => (v == null ? "–" : `${v}${suf}`); const $ = (c: number) => `$${(c / 100).toFixed(2)}`;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Tile label="Started" value={String(t.started)} note={`${t.inProgress} still in progress`} />
        <Tile label="Completed" value={String(t.paid)} note={`${p(t.completionPct, "%")} of finished`} tone={t.completionPct != null && t.completionPct < 70 ? "bad" : undefined} />
        <Tile label="Abandoned" value={String(t.abandoned)} note={$(t.abandonedCents)} tone={t.abandoned ? "bad" : undefined} />
        <Tile label="Paid another way" value={$(t.recoveredCents)} note="payer came back" />
        <Tile label="Still unpaid" value={$(t.stillUnpaidCents)} tone={t.stillUnpaidCents ? "bad" : undefined} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className={card}><h3 className="mb-2 font-black text-slate-800">By payment method</h3><Table head={["Method", "Started", "Paid", "Abandoned", "Completion", "Abandoned value"]} rows={d.byMethod.map((m) => [m.method, m.started, m.paid, m.abandoned, p(m.completionPct, "%"), $(m.abandonedCents)])} empty="No online checkouts in this period." /></section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">By month</h3><Table head={["Month", "Started", "Paid", "Abandoned"]} rows={d.byMonth.map((m) => [m.month, m.started, m.paid, m.abandoned])} empty="" /></section>
      </div>
      <ul className="list-disc pl-5 text-xs text-slate-500">{d.notes.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
  );
}

function RemindersView({ d }: { d: ReminderReport }) {
  const t = d.totals; const p = (v: number | null, suf = "") => (v == null ? "–" : `${v}${suf}`); const $ = (c: number) => `$${(c / 100).toFixed(2)}`;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Tile label="Reminded" value={String(t.reminded)} note="payments and instalments" />
        <Tile label="Paid within a week" value={p(t.weekPct, "%")} note={`${t.paidWithinWeek} after the last reminder`} />
        <Tile label="Paid at all" value={p(t.paidPct, "%")} note={`${t.paid} paid`} />
        <Tile label="Recovered" value={$(t.recoveredCents)} note="paid after a reminder" />
        <Tile label="Still owing" value={$(t.outstandingCents)} note={`${t.stillUnpaid} unpaid`} tone={t.stillUnpaid ? "bad" : undefined} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className={card}><h3 className="mb-2 font-black text-slate-800">By last reminder sent</h3><Table head={["Last reminder", "Reminded", "Paid within a week", "Paid later", "Unpaid", "Paid in a week", "Still owing"]} rows={d.byStage.map((s) => [s.label, s.reminded, s.paidWithinWeek, s.paidLater, s.stillUnpaid, p(s.weekPct, "%"), $(s.outstandingCents)])} empty="No reminders were sent in this period." /></section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Each reminder compared</h3><Table head={["Reminder", "Sent", "Paid within a week", "Unpaid", "Paid in a week"]} rows={d.perReminder.map((s) => [s.label, s.sent, s.paidWithinWeek, s.stillUnpaid, p(s.weekPct, "%")])} empty="Nothing to compare yet. Each reminder's date is recorded from now on, so this fills in as reminders go out." /></section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">By month</h3><Table head={["Month", "Reminded", "Paid", "Paid %"]} rows={d.byMonth.map((m) => [m.month, m.reminded, m.paid, p(m.paidPct, "%")])} empty="" /></section>
      </div>
      <ul className="list-disc pl-5 text-xs text-slate-500">{d.notes.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
  );
}

function FineSideView({ title, s, empty }: { title: string; s: FineSide; empty: string }) {
  const p = (v: number | null, suf = "") => (v == null ? "–" : `${v}${suf}`); const $ = (c: number) => `$${(c / 100).toFixed(2)}`;
  return (
    <section className="space-y-3">
      <h3 className="font-black text-slate-800">{title}</h3>
      {s.total === 0 ? <p className="text-sm text-slate-500">{empty}</p> : (
        <>
          <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
            <Tile label="Fines" value={String(s.total)} note={`${s.waived} waived`} />
            <Tile label="Paid" value={p(s.paidPct, "%")} note={`${s.paid} paid · ${$(s.paidCents)}`} />
            <Tile label="Days to pay" value={p(s.avgDaysToPay)} note="average" />
            <Tile label="Still open" value={String(s.open)} tone={s.open ? "bad" : undefined} />
            <Tile label="Still owing" value={$(s.openCents)} tone={s.openCents ? "bad" : undefined} />
          </div>
          <div className="grid gap-5 lg:grid-cols-2">
            <section className={card}><h4 className="mb-2 font-black text-slate-800">By reminders sent</h4><Table head={["Reminders", "Fines", "Paid", "Waived", "Open", "Paid", "Still owing"]} rows={s.byReminders.map((b) => [b.label, b.fines, b.paid, b.waived, b.open, p(b.paidPct, "%"), $(b.openCents)])} empty="" /></section>
            <section className={card}><h4 className="mb-2 font-black text-slate-800">Each reminder compared</h4><Table head={["Reminder", "Sent", "Paid within a week", "Open", "Paid in a week"]} rows={s.perReminder.map((x) => [`Reminder ${x.n}`, x.sent, x.paidWithinWeek, x.open, p(x.weekPct, "%")])} empty="Nothing to compare yet. Each reminder's date is recorded from now on." /></section>
          </div>
        </>
      )}
    </section>
  );
}

function FinesView({ d }: { d: FinesReport }) {
  return (
    <div className="space-y-6">
      <FineSideView title="Fines you issued" s={d.issued} empty="You issued no fines in this period." />
      <FineSideView title="Fines you were billed" s={d.billed} empty="No fines were billed to you in this period." />
      <ul className="list-disc pl-5 text-xs text-slate-500">{d.notes.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
  );
}

function ReachView({ d }: { d: ReachReport }) {
  const p = (v: number | null, suf = "") => (v == null ? "–" : `${v}${suf}`);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="In-app sent" value={String(d.inApp.total)} />
        <Tile label="Read" value={p(d.inApp.readPct, "%")} note={`${d.inApp.read} read`} tone={d.inApp.readPct != null && d.inApp.readPct < 40 ? "bad" : undefined} />
        <Tile label="Read within 2 days" value={p(d.inApp.readWithin2DaysPct, "%")} />
        <Tile label="Failed deliveries" value={String(d.channels.reduce((s, c) => s + c.failed, 0))} tone={d.channels.some((c) => c.failed) ? "bad" : undefined} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Delivery by channel</h3><Table head={["Channel", "Delivered", "Failed", "Success"]} rows={d.channels.map((c) => [c.channel, c.sent, c.failed, p(c.successPct, "%")])} empty="No deliveries logged in this period." /></section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Delivery by category</h3><Table head={["Category", "Delivered", "Failed", "Success"]} rows={d.categories.map((c) => [c.category, c.sent, c.failed, p(c.successPct, "%")])} empty="" /></section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Why deliveries failed</h3><Table head={["Reason", "Count"]} rows={d.errors.map((e) => [e.error, e.count])} empty="No failures." /></section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">In-app read rate by type</h3><Table head={["Type", "Sent", "Read"]} rows={d.inApp.byType.map((t) => [t.type, t.total, p(t.readPct, "%")])} empty="" /></section>
      </div>
      <ul className="list-disc pl-5 text-xs text-slate-500">{d.notes.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
  );
}

function VolunteersView({ d }: { d: VolunteerReport }) {
  const t = d.totals; const p = (v: number | null, suf = "") => (v == null ? "–" : `${v}${suf}`);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Tile label="Shifts" value={String(t.shifts)} note={`${t.places} places needed`} />
        <Tile label="Fill rate" value={p(t.fillPct, "%")} note={`${t.unfilled} places unfilled`} tone={t.fillPct != null && t.fillPct < 70 ? "bad" : undefined} />
        <Tile label="Hours given" value={String(t.hoursGiven)} note={`${t.volunteers} volunteers`} />
        <Tile label="Average each" value={p(t.avgHoursEach, " h")} note={d.topSharePct == null ? undefined : `top 10% give ${d.topSharePct}% of hours`} tone={d.topSharePct != null && d.topSharePct >= 50 ? "bad" : undefined} />
        <Tile label="Still to fill" value={String(t.upcomingUnfilled)} note={`${t.needCover} cover requests`} tone={t.upcomingUnfilled ? "bad" : undefined} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className={card}><h3 className="mb-2 font-black text-slate-800">By kind of shift</h3><Table head={["Kind", "Shifts", "Places", "Filled", "Fill rate", "Hours"]} rows={d.byKind.map((k) => [k.kind, k.shifts, k.places, k.filled, p(k.fillPct, "%"), k.hours])} empty="No shifts in this period." /></section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">By month</h3><Table head={["Month", "Shifts", "Places", "Filled", "Fill rate"]} rows={d.byMonth.map((m) => [m.month, m.shifts, m.places, m.filled, p(m.fillPct, "%")])} empty="" /></section>
      </div>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">Top 10 volunteers by hours</h3><Table head={["#", "Volunteer", "Shifts", "Hours"]} rows={d.top.map((v, i) => [i + 1, v.name, v.shifts, v.hours])} empty="No completed shifts yet." /></section>
      <ul className="list-disc pl-5 text-xs text-slate-500">{d.notes.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
  );
}

function PlayerLoadView({ d }: { d: PlayerLoadReport }) {
  const t = d.summary;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Players used" value={String(t.players)} note={`${t.teams} teams`} />
        <Tile label="Heavy load" value={String(t.heavy)} note="in 90%+ of games" tone={t.heavy ? "bad" : undefined} />
        <Tile label="Light load" value={String(t.light)} note="under 25% of games" />
        <Tile label="Named, never played" value={String(t.unused)} tone={t.unused ? "bad" : undefined} />
      </div>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">By team</h3><Table head={["Team", "Club", "Games", "Players used", "Average games", "Heavy", "Light", "Never played"]} rows={d.teams.map((x) => [x.team, x.club, x.games, x.players, x.avgGames ?? "–", x.heavy, x.light, x.unused])} empty="No line-ups recorded for this season." /></section>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Most games</h3><Table head={["Player", "Team", "Played", "% of games"]} rows={d.heaviest.map((p) => [p.name, p.team, p.played, `${p.pct}%`])} empty="" /></section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Light load</h3><Table head={["Player", "Team", "Played", "% of games"]} rows={d.lightest.map((p) => [p.name, p.team, p.played, `${p.pct}%`])} empty="Nobody under 25%." /></section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Named but never played</h3><Table head={["Player", "Team", "Named"]} rows={d.unused.map((p) => [p.name, p.team, p.named])} empty="None." /></section>
      </div>
      <ul className="list-disc pl-5 text-xs text-slate-500">{d.notes.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
  );
}

function TrendsView({ d }: { d: TrendsReport }) {
  return (
    <div className="space-y-5">
      {d.competitions.length === 0 && <section className={card}><p className="text-sm text-slate-500">No completed rounds for this season.</p></section>}
      {d.competitions.map((c) => (
        <section key={c.id} className={card}>
          <h3 className="mb-3 font-black text-slate-800">{c.name}</h3>
          <p className="mb-1 text-xs font-black uppercase text-slate-500">Scoring by round</p>
          <Table head={["Round", "Games", "Goals a game", "Average margin", "Draws"]} rows={c.rounds.map((r) => [r.round, r.games, r.goalsPerGame, r.avgMargin, `${r.drawPct}%`])} empty="" />
          <p className="mb-1 mt-4 text-xs font-black uppercase text-slate-500">Ladder position after each round</p>
          <div className="overflow-x-auto"><Table head={["Team", ...c.roundNumbers.map((n) => `R${n}`), "Change"]} rows={c.teams.map((t) => [t.name, ...t.positions.map((x) => x ?? "–"), t.change == null ? "–" : t.change > 0 ? `+${t.change}` : String(t.change)])} empty="" /></div>
        </section>
      ))}
      <ul className="list-disc pl-5 text-xs text-slate-500">{d.notes.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
  );
}

function SiteStatsView({ d }: { d: SiteStatsReport }) {
  const t = d.totals; const ctr = t.sponsorImpressions ? `${Math.round((t.sponsorClicks / t.sponsorImpressions) * 1000) / 10}%` : "–";
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Tile label="Page views" value={String(t.pageViews)} note={`${d.from} to ${d.to}`} />
        <Tile label="Link clicks" value={String(t.linkClicks)} />
        <Tile label="Sponsor clicks" value={String(t.sponsorClicks)} note={`${t.sponsorImpressions} shown, ${ctr} clicked`} />
        <Tile label="Player profile views" value={String(t.playerViews)} />
        <Tile label="Months counted" value={String(d.byMonth.length)} />
      </div>
      <div className="grid gap-5 lg:grid-cols-2">
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Top pages</h3><Table head={["Page", "Views"]} rows={d.topPages.map((r) => [r.ref, r.count])} empty="No page views counted yet." /></section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Top links clicked</h3><Table head={["Link", "Clicks"]} rows={d.topLinks.map((r) => [r.label, r.count])} empty="No outbound clicks yet." /></section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Sponsors and partners</h3><Table head={["Sponsor", "Clicks", "Shown", "Click rate"]} rows={d.sponsors.map((r) => [r.label, r.clicks, r.impressions, r.ctrPct == null ? "–" : `${r.ctrPct}%`])} empty="No sponsor activity yet." /></section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Top 5 players viewed</h3><Table head={["#", "Player", "Views"]} rows={d.topPlayers.map((r, i) => [i + 1, r.name, r.views])} empty="No player profile views yet." /></section>
      </div>
      {d.playersByDivision.length > 0 && (
        <section className={card}>
          <h3 className="mb-3 font-black text-slate-800">Top 5 players viewed, by division</h3>
          <div className="grid gap-5 lg:grid-cols-2">{d.playersByDivision.map((x) => (<div key={x.division}><p className="mb-1 text-xs font-black uppercase text-slate-500">{x.division}</p><Table head={["#", "Player", "Views"]} rows={x.players.map((r, i) => [i + 1, r.name, r.views])} empty="" /></div>))}</div>
        </section>
      )}
      {d.byClub.length > 0 && <section className={card}><h3 className="mb-2 font-black text-slate-800">By club</h3><Table head={["Club", "Page views", "Link clicks", "Sponsor clicks", "Player views"]} rows={d.byClub.map((c) => [c.name, c.pageViews, c.linkClicks, c.sponsorClicks, c.playerViews])} empty="" /></section>}
      <ul className="list-disc pl-5 text-xs text-slate-500">{d.notes.map((x) => <li key={x}>{x}</li>)}</ul>
    </div>
  );
}

function MatchStatsView({ d }: { d: MatchStatsReport }) {
  const t = d.totals; const p = (v: number | null, suf = "") => (v == null ? "–" : `${v}${suf}`);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Games" value={String(t.games)} note={`${t.goals} goals`} />
        <Tile label="Corners awarded" value={String(t.pcAwarded)} />
        <Tile label="Corner goals" value={String(t.pcGoals)} />
        <Tile label="Corner conversion" value={p(t.pcConversionPct, "%")} />
      </div>
      <section className={card}>
        <h3 className="mb-2 font-black text-slate-800">Penalty corner conversion by division</h3>
        <Table head={["Division", "Games", "Goals", "Awarded", "Goals from corners", "Conversion", "Green", "Yellow", "Red"]} rows={d.divisions.map((x) => [x.name, x.games, x.goals, x.pcAwarded, x.pcGoals, p(x.pcConversionPct, "%"), x.cards.green, x.cards.yellow, x.cards.red])} empty="No completed games for this season." />
        <ul className="mt-3 list-disc pl-5 text-xs text-slate-500">{d.notes.map((n) => <li key={n}>{n}</li>)}</ul>
      </section>
      {d.divisions.map((x) => (
        <section key={x.id} className={card}>
          <h3 className="mb-3 font-black text-slate-800">{x.name}</h3>
          <div className="grid gap-5 lg:grid-cols-2">
            <div><p className="mb-1 text-xs font-black uppercase text-slate-500">Top 10 best on ground (vote points)</p><Table head={["#", "Player", "Team", "Points", "Firsts"]} rows={x.topVotes.map((r, i) => [i + 1, r.name, r.teamName, r.points, r.firsts])} empty="No closed votes yet." /></div>
            <div><p className="mb-1 text-xs font-black uppercase text-slate-500">Top scorers</p><Table head={["#", "Player", "Team", "Goals", "From corners"]} rows={x.topScorers.map((r, i) => [i + 1, r.name, r.teamName, r.goals, r.pcGoals])} empty="No scorers recorded." /></div>
            {x.strokes.taken > 0 && <div><p className="mb-1 text-xs font-black uppercase text-slate-500">Penalty strokes ({x.strokes.goals} from {x.strokes.taken}, {p(x.strokes.conversionPct, "%")})</p><Table head={["Team", "Taken", "Scored", "Conversion"]} rows={x.strokes.byTeam.map((t) => [t.name, t.taken, t.goals, p(t.conversionPct, "%")])} empty="" /></div>}
            {x.topKeepers.length > 0 && <div><p className="mb-1 text-xs font-black uppercase text-slate-500">Goalkeeper saves ({x.saves} in total)</p><Table head={["#", "Goalkeeper", "Team", "Saves"]} rows={x.topKeepers.map((k, i) => [i + 1, k.name, k.teamName, k.saves])} empty="" /></div>}
            {x.cardsByTeam.length > 0 && <div><p className="mb-1 text-xs font-black uppercase text-slate-500">Cards by team</p><Table head={["Team", "Green", "Yellow", "Red"]} rows={x.cardsByTeam.map((t) => [t.name, t.green, t.yellow, t.red])} empty="" /></div>}
            {x.pcByTeam.length > 0 && <div className="lg:col-span-2"><p className="mb-1 text-xs font-black uppercase text-slate-500">Corner conversion by team</p><Table head={["Team", "Awarded", "Goals", "Conversion"]} rows={x.pcByTeam.map((r) => [r.name, r.awarded, r.goals, p(r.conversionPct, "%")])} empty="" /></div>}
          </div>
        </section>
      ))}
      {d.tournaments.length > 0 && (
        <section className={card}>
          <h3 className="mb-2 font-black text-slate-800">Tournaments</h3>
          <Table head={["Tournament", "Games", "Goals", "Goals/game", "Drawn", "Shootouts", "Forfeits", "Biggest margin"]} rows={d.tournaments.map((r) => [r.name, r.games, r.goals, p(r.goalsPerGame), p(r.drawnPct, "%"), r.shootouts, r.forfeits, r.biggestMargin])} empty="" />
        </section>
      )}
    </div>
  );
}

function AssocMoneyView({ d }: { d: AssocMoneyReport }) {
  const a = d.affiliation, u = d.umpires;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Affiliation billed" value={money(a.billedCents)} note={a.collectedPct == null ? undefined : `${a.collectedPct}% collected`} />
        <Tile label="Overdue from clubs" value={money(a.overdueCents)} tone={a.overdueCents ? "bad" : undefined} />
        <Tile label="Biggest income source" value={`${d.biggestSourcePct}%`} note={d.sources[0]?.label} tone={d.biggestSourcePct >= 70 ? "bad" : undefined} />
        <Tile label="Umpire cost a game" value={u.perGameCents == null ? "–" : money2(u.perGameCents)} note={`${money(u.totalCents)} over ${u.games} games`} />
      </div>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">Affiliation and levies by club</h3>
        <Table head={["Club", "Billed", "Paid", "Overdue", "Collected"]} rows={a.byClub.map((c) => [c.name, money2(c.billedCents), money2(c.paidCents), <span key="o" className={c.overdueCents ? "font-black text-red-700" : ""}>{money2(c.overdueCents)}</span>, c.collectedPct == null ? "–" : `${c.collectedPct}%`])} empty="No affiliation fees billed in this period." /></section>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">Income by source</h3>
        <Table head={["Source", "Amount", "Share"]} rows={d.sources.map((s) => [s.label, money2(s.cents), <Bar key="b" pct={s.sharePct} label={s.label} />])} empty="No income recorded." /></section>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">Umpire cost by competition</h3>
        <Table head={["Competition", "Games", "Total", "A game", "Paid", "Not yet paid"]} rows={u.byCompetition.map((r) => [r.name, r.games, money2(r.totalCents), r.perGameCents == null ? "–" : money2(r.perGameCents), money2(r.paidCents), money2(r.unpaidCents)])} empty="No umpire payment lines." />
        <ul className="mt-3 list-disc pl-5 text-xs text-slate-500">{d.notes.map((n) => <li key={n}>{n}</li>)}</ul></section>
    </div>
  );
}

function OfficiatingView({ d }: { d: OfficiatingCoverReport }) {
  const w = d.workload;
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Games fully covered" value={d.coveredPct == null ? "–" : `${d.coveredPct}%`} note={`${d.covered} of ${d.games}`} />
        <Tile label="No umpire" value={String(d.noUmpire)} tone={d.noUmpire ? "bad" : undefined} note={`${d.short} short`} />
        <Tile label={`Next ${d.upcomingDays} days`} value={String(d.upcoming.noUmpire + d.upcoming.short)} tone={d.upcoming.noUmpire ? "bad" : undefined} note={`of ${d.upcoming.games} games need umpires; ${d.upcoming.unconfirmed} not all confirmed`} />
        <Tile label="Umpires used" value={`${w.used} of ${w.registered}`} note={`${w.overloaded} overloaded, busiest ${w.max} games`} />
      </div>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">Cover by competition</h3>
        <Table head={["Competition", "Games", "No umpire", "Short", "Declined", "Unconfirmed soon", "Covered"]} rows={d.byCompetition.map((r) => [r.name, r.games, r.noUmpire, r.short, r.declined, r.unconfirmed, r.coveredPct == null ? "–" : `${r.coveredPct}%`])} empty="No games." /></section>
      <div className="grid gap-5 md:grid-cols-2">
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Games each</h3><Table head={["", "Umpires"]} rows={w.buckets.map((b) => [b.label, b.umpires])} /></section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Appointments by qualification</h3><Table head={["Qualification", "Appointments"]} rows={d.byTier.map((t) => [t.tier, t.slots])} empty="None." /></section>
      </div>
      <ul className="list-disc pl-5 text-xs text-slate-500">{d.notes.map((n) => <li key={n}>{n}</li>)}</ul>
    </div>
  );
}

function ChannelsView({ d }: { d: ChannelsReport }) {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Registered" value={String(d.people)} note={`${d.newPeople} new (${d.newPct}%), ${d.returningPeople} returning`} />
        <Tile label="Busiest month" value={d.timing.peakMonth ?? "–"} note={`${d.timing.dated} dated registrations`} />
        <Tile label="Half registered by" value={d.timing.half ?? "–"} />
        <Tile label="In the first week" value={`${d.timing.firstWeekPct}%`} note="of dated registrations" />
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        <section className={card}><h3 className="mb-2 font-black text-slate-800">How people registered</h3>
          <Table head={["Channel", "People", "Share"]} rows={d.channels.map((c) => [c.label, c.people, <Bar key="b" pct={c.sharePct} label={c.label} />])} empty="No registrations." /></section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Day of the week</h3>
          <Table head={["Day", "People", "Share"]} rows={d.byWeekday.map((w) => [w.day, w.people, <Bar key="b" pct={w.sharePct} label={w.day} />])} empty="No dated registrations." /></section>
      </div>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">When people registered, against last season</h3>
        <Table head={["Month", "This season", "Season before"]} rows={d.byMonth.map((m) => [m.month, m.thisSeason, m.lastSeason])} empty="No dated registrations." />
        <ul className="mt-3 list-disc pl-5 text-xs text-slate-500">{d.notes.map((n) => <li key={n}>{n}</li>)}</ul></section>
    </div>
  );
}

function LeavingView({ d, base, live }: { d: LeavingReport; base: string; live: boolean }) {
  const [list, setList] = useState<{ reasons: { id: string; label: string }[]; lapsed: LapsedPerson[] } | null>(null);
  const [saving, setSaving] = useState("");
  const [q, setQ] = useState("");
  const [onlyOpen, setOnlyOpen] = useState(true);
  useEffect(() => { if (live) call(`${base}/leaving?season=${d.season}&year=${d.season}`).then(setList).catch(() => setList(null)); }, [live, base, d.season]);
  async function record(memberId: string, reason: string) {
    setSaving(memberId);
    try { await call(`${base}/leaving`, "PUT", { memberId, season: d.season, reason }); setList((l) => (l ? { ...l, lapsed: l.lapsed.map((x) => (x.memberId === memberId ? { ...x, reason: reason || undefined } : x)) } : l)); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't save"); }
    finally { setSaving(""); }
  }
  const shown = (list?.lapsed ?? []).filter((x) => (!onlyOpen || !x.reason) && x.name.toLowerCase().includes(q.toLowerCase())).slice(0, 200);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile label="Not back yet" value={String(d.lapsed)} note={`${d.lapsedPct}% of ${d.registeredBefore} from ${d.previousSeason}`} tone={d.lapsedPct >= 30 ? "bad" : undefined} />
        <Tile label="Registered again" value={String(d.returned)} />
        <Tile label="Only one season" value={String(d.oneSeasonOnly)} note="left after their first" />
        <Tile label="Reason known" value={`${d.withReasonPct}%`} note={`${d.withReason} of ${d.lapsed}`} />
      </div>
      <div className="grid gap-5 md:grid-cols-2">
        <section className={card}><h3 className="mb-2 font-black text-slate-800">Why people left</h3>
          <Table head={["Reason", "People", "Share"]} rows={d.byReason.map((r) => [r.label, r.count, <Bar key="b" pct={r.sharePct} label={r.label} />])} empty="No reasons recorded yet." /></section>
        <section className={card}><h3 className="mb-2 font-black text-slate-800">By age group</h3>
          <Table head={["Age group", "Not back", "Of", "Rate"]} rows={d.byAge.map((a) => [a.ageGroup, a.lapsed, a.of, `${a.lapsedPct}%`])} empty="No one registered last season." /></section>
      </div>
      <section className={card}><h3 className="mb-2 font-black text-slate-800">By gender</h3>
        <Table head={["Gender", "Not back", "Of", "Rate"]} rows={d.byGender.map((g) => [g.gender, g.lapsed, g.of, `${g.lapsedPct}%`])} />
        <ul className="mt-3 list-disc pl-5 text-xs text-slate-500">{d.notes.map((n) => <li key={n}>{n}</li>)}</ul></section>
      {live && (
        <section className={`${card} print:hidden`}>
          <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-black text-slate-800">Record why people left</h3>
            <div className="flex items-center gap-3">
              <input aria-label="Search by name" placeholder="Search by name" className={inputCls} value={q} onChange={(e) => setQ(e.target.value)} />
              <label className="flex items-center gap-1 text-xs font-bold text-slate-600"><input type="checkbox" checked={onlyOpen} onChange={(e) => setOnlyOpen(e.target.checked)} /> Without a reason</label>
            </div>
          </div>
          {!list ? <p className="text-sm text-slate-500">Loading…</p> : (
            <Table head={["Name", "Age group", "Seasons", "Reason"]} empty="Nobody to show."
              rows={shown.map((x) => [x.name, x.ageGroup, x.seasonsRegistered, <select key="r" aria-label={`Reason for ${x.name}`} disabled={saving === x.memberId} className={inputCls} value={x.reason ?? ""} onChange={(e) => void record(x.memberId, e.target.value)}><option value="">Not known</option>{list.reasons.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}</select>])} />
          )}
          <p className="mt-2 text-xs text-slate-500">This list shows names, so it is only on screen. Saved and downloaded reports hold counts only.</p>
        </section>
      )}
    </div>
  );
}

interface AccessInfo { why?: { reports: boolean; finance: boolean; roles: string[] }; others: { label: string; href: string; icon: string; description: string }[]; kinds: string[]; who: Record<string, string>; canEdit: boolean; roleLabels: Record<string, string>; defaults: Record<string, string[]>; overrides: Record<string, string[]> }

/** The "who can see this" line, with a small editor for administrators. */
function WhoCanSee({ kind, acc, base, onChanged }: { kind: Kind; acc: AccessInfo; base: string; onChanged: () => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [busy, setBusy] = useState(false);
  const current = acc.overrides[kind] ?? acc.defaults[kind];
  const restricted = current != null;
  const [picked, setPicked] = useState<string[]>(current ?? []);
  useEffect(() => { setPicked(acc.overrides[kind] ?? acc.defaults[kind] ?? []); setEditing(false); }, [kind, acc]);
  async function put(roles: string[] | null) {
    setBusy(true);
    try { await call(`${base}/access`, "PUT", { kind, roles }); await onChanged(); toast.success("Saved who can see this report"); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't save"); }
    finally { setBusy(false); }
  }
  const money = acc.who[kind]?.startsWith("People with finance");
  return (
    <div className="rounded-xl bg-slate-50 px-3 py-2 text-xs text-slate-600 print:hidden">
      <span className="font-black text-slate-700">Who can see this: </span>{acc.who[kind]}
      {acc.canEdit && !money && <button className="ml-2 font-black text-teal-700 underline" onClick={() => setEditing((v) => !v)}>{editing ? "Close" : "Change"}</button>}
      {editing && (
        <div className="mt-2 space-y-2">
          <p>Administrators and committee always can. Tick the other roles that may open this report. Leave none ticked to keep it to administrators and committee.</p>
          <div className="flex flex-wrap gap-x-4 gap-y-1">
            {Object.entries(acc.roleLabels).filter(([r]) => !["super-admin", "association-admin", "club-admin", "assoc-committee", "club-committee"].includes(r)).map(([r, l]) => (
              <label key={r} className="inline-flex items-center gap-1 font-semibold"><input type="checkbox" checked={picked.includes(r)} onChange={(e) => setPicked((p) => (e.target.checked ? [...p, r] : p.filter((x) => x !== r)))} /> {l}</label>
            ))}
          </div>
          <div className="flex gap-2">
            <button disabled={busy} className="rounded-lg bg-teal-600 px-3 py-1 font-black text-white disabled:opacity-50" onClick={() => void put(picked)}>Save</button>
            {restricted && acc.overrides[kind] && <button disabled={busy} className="rounded-lg border border-slate-300 px-3 py-1 font-black" onClick={() => void put(null)}>Back to the standard list</button>}
          </div>
        </div>
      )}
    </div>
  );
}

function Insights() {
  const qs = useSearchParams();
  const [scope, setScope] = useState<{ type: "club" | "association"; id: string } | null>(() => { const t = qs.get("scope"), id = qs.get("id"); return (t === "club" || t === "association") && id ? { type: t, id } : null; });
  const [year, setYear] = useState(defaultYear());
  const [kind, setKind] = useState<Kind | "archive" | "public" | "other" | "access">(() => { const k = qs.get("kind"); if (k && (k === "archive" || k === "public" || k === "other" || k === "access" || k in LABEL)) return k as Kind | "archive" | "public" | "other" | "access"; const g = INSIGHT_GROUPS.find((x) => x.key === qs.get("group")); return (g?.kinds[0] as Kind | "archive" | "public" | "other" | "access" | undefined) ?? "sales"; });
  const [data, setData] = useState<unknown>(null);
  const [org, setOrg] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [minSquad, setMinSquad] = useState(11);
  const [snaps, setSnaps] = useState<Snap[]>([]);
  const [open, setOpen] = useState<{ snap: Snap; data: unknown } | null>(null);
  const [label, setLabel] = useState("");
  const [opening, setOpening] = useState("");

  useEffect(() => {
    if (scope) return;
    fetch("/api/auth/me").then((r) => (r.ok ? r.json() : null)).then((d) => {
      const u = d?.user as { clubId?: string | null; associationId?: string | null } | undefined;
      if (u?.associationId) setScope({ type: "association", id: u.associationId }); else if (u?.clubId) setScope({ type: "club", id: u.clubId });
    }).catch(() => undefined);
  }, [scope]);

  const base = scope ? `/api/admin/insights/${scope.type}/${encodeURIComponent(scope.id)}` : "";
  const [acc, setAcc] = useState<AccessInfo | null>(null);
  const loadAccess = useCallback(async () => { if (!base) return; try { setAcc(await call(`${base}/access`)); } catch { setAcc(null); } }, [base]);
  useEffect(() => { void loadAccess(); }, [loadAccess]);
  const qsYear = `year=${year}&season=${year}&minSquad=${minSquad}${kindUsesOpening(kind) && opening.trim() ? `&opening=${encodeURIComponent(opening.trim())}` : ""}`;
  const allTabs: (Kind | "archive" | "public" | "other" | "access")[] = useMemo(() => (scope?.type === "association" ? ["sales", "money", "cash", "counts", "targets", "forecast", "channels", "leaving", "families", "catchment", "engagement", "safety", "squads", "officials", "competition", "assocmoney", "fines", "officiating", "league", "matchstats", "sitestats", "playerload", "trends", "fairness", "mostgames", "volunteers", "checkouts", "reminders", "reach", "privacyclock", "public", "other", "access", "archive"] : ["sales", "money", "cash", "counts", "targets", "forecast", "channels", "leaving", "families", "catchment", "engagement", "safety", "squads", "officials", "sitestats", "playerload", "mostgames", "volunteers", "checkouts", "reminders", "reach", "privacyclock", "public", "other", "access", "archive"]), [scope]);
  // Only the reports this person's role may open; until the list arrives, everything is shown and the server still refuses.
  const tabs = useMemo(() => (acc ? allTabs.filter((t) => t === "archive" || t === "public" || t === "access" || (t === "other" ? acc.others.length > 0 : acc.kinds.includes(t))) : allTabs), [allTabs, acc]);
  useEffect(() => { if (acc && kind !== "archive" && kind !== "public" && kind !== "other" && kind !== "access" && !acc.kinds.includes(kind) && tabs.length) setKind(tabs[0]); }, [acc, kind, tabs]);

  const groups = useMemo(() => groupTabs(tabs), [tabs]);
  const activeGroup = groups.find((g) => g.kinds.includes(kind)) ?? groups[0];

  const load = useCallback(async () => {
    if (!base) return;
    setError(""); setOpen(null);
    try {
      if (kind === "archive") { setSnaps((await call(`${base}/archive`)).snapshots); return; }
      setData(null);
      const j = await call(`${base}/report/${kind}?${qsYear}`);
      setData(j.data); setOrg(j.organisation);
    } catch (e) { setError(e instanceof Error ? e.message : "Couldn't load"); }
  }, [base, kind, qsYear]);
  useEffect(() => { void load(); }, [load]);

  async function save(kinds?: Kind[]) {
    setBusy(true);
    try { const r = await call(`${base}/archive`, "POST", { kinds, label, year, season: String(year) }); toast.success(`Saved ${r.saved.length} report${r.saved.length === 1 ? "" : "s"} to the archive`); setLabel(""); if (kind === "archive") await load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't save"); }
    finally { setBusy(false); }
  }
  async function openSnap(s: Snap) { try { const j = await call(`${base}/archive/${s.snapshotId}`); setOpen({ snap: s, data: j.snapshot.data }); } catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't open"); } }

  async function lock(clear = false) {
    if (!(await askConfirm(clear ? "Clear the starting point for this season?" : "Set this season as the starting point?"))) return;
    setBusy(true);
    try { await call(`${base}/targets`, clear ? "DELETE" : "PUT", clear ? undefined : { season: String(year) }); toast.success(clear ? "Starting point cleared" : `Season ${year} is now the starting point`); await load(); }
    catch (e) { toast.error(e instanceof Error ? e.message : "Couldn't save"); }
    finally { setBusy(false); }
  }
  const view = (k: Kind, d: unknown, live = false) => k === "sales" ? <SalesView d={d as SalesReport} /> : k === "money" ? <MoneyView d={d as Money} /> : k === "league" ? <LeagueView d={d as League} /> : k === "cash" ? <CashView d={d as CashForecast} /> : k === "targets" ? <TargetsView d={d as TargetsReport} busy={busy} onLock={live ? () => void lock() : undefined} onClear={live ? () => void lock(true) : undefined} /> : k === "forecast" ? <ForecastView d={d as Forecast} /> : k === "channels" ? <ChannelsView d={d as ChannelsReport} /> : k === "leaving" ? <LeavingView d={d as LeavingReport} base={base} live={live} /> : k === "families" ? <FamiliesView d={d as FamilyReport} /> : k === "catchment" ? <CatchmentView d={d as CatchmentReport} /> : k === "safety" ? <SafetyView d={d as SafetyReport} /> : k === "engagement" ? <EngagementView d={d as EngagementReport} /> : k === "mostgames" ? <MostGamesView d={d as MostGamesReport} /> : k === "fairness" ? <FairnessView d={d as FairnessReport} /> : k === "privacyclock" ? <PrivacyClockView d={d as PrivacyClockReport} /> : k === "checkouts" ? <CheckoutsView d={d as CheckoutReport} /> : k === "reminders" ? <RemindersView d={d as ReminderReport} /> : k === "fines" ? <FinesView d={d as FinesReport} /> : k === "reach" ? <ReachView d={d as ReachReport} /> : k === "volunteers" ? <VolunteersView d={d as VolunteerReport} /> : k === "playerload" ? <PlayerLoadView d={d as PlayerLoadReport} /> : k === "trends" ? <TrendsView d={d as TrendsReport} /> : k === "sitestats" ? <SiteStatsView d={d as SiteStatsReport} /> : k === "matchstats" ? <MatchStatsView d={d as MatchStatsReport} /> : k === "competition" ? <CompetitionView d={d as CompetitionReport} /> : k === "assocmoney" ? <AssocMoneyView d={d as AssocMoneyReport} /> : k === "officiating" ? <OfficiatingView d={d as OfficiatingCoverReport} /> : k === "squads" ? <SquadsView d={d as SquadReport} /> : k === "officials" ? <OfficialsView d={d as OfficialsReport} /> : <CountsView d={d as CountsHistory} />;
  const years = Array.from({ length: 8 }, (_, i) => defaultYear() - i);

  return (
    <div className="space-y-5 print:space-y-3">
      <div className="print:hidden"><PageHeader eyebrow="Reports" title="Reports and board packs" subtitle={org ? `${org}: figures for the AGM, the committee and the year ahead` : "Sales, money, clubs and members, saved and downloadable"} /></div>
      {!scope && <p className="text-sm text-slate-500">Finding your organisation…</p>}
      {scope && (
        <>
          <div className="flex flex-wrap items-center gap-2 print:hidden">
            <div className="flex w-full flex-col gap-2">
              <div role="tablist" aria-label="Report group" className="flex flex-wrap gap-1">
                {groups.map((g) => <button key={g.key} role="tab" aria-selected={g.key === activeGroup?.key} onClick={() => setKind(g.kinds[0] as Kind | "archive" | "public" | "other" | "access")} className={`rounded-xl border-2 px-3 py-1.5 text-sm font-black ${g.key === activeGroup?.key ? "border-teal-600 bg-teal-600 text-white" : "border-slate-200 bg-white text-slate-700 hover:border-teal-400"}`}><span aria-hidden>{g.icon}</span> {g.label}</button>)}
              </div>
              {activeGroup && activeGroup.kinds.length > 1 && (
                <div role="tablist" aria-label="Report" className="flex flex-wrap gap-1 rounded-2xl bg-slate-100 p-1">
                  {activeGroup.kinds.map((t) => <button key={t} role="tab" aria-selected={kind === t} onClick={() => setKind(t as Kind | "archive" | "public" | "other" | "access")} className={`rounded-xl px-3 py-1.5 text-sm font-black ${kind === t ? "bg-white text-slate-900 shadow" : "text-slate-600"}`}>{t === "archive" ? "Archive" : t === "public" ? "Public figures" : t === "other" ? "Older report pages" : t === "access" ? "Who sees what" : LABEL[t as Kind]}</button>)}
                </div>
              )}
            </div>
            <label className="text-xs font-black uppercase text-slate-500">Year
              <select className={`${inputCls} ml-2`} value={year} onChange={(e) => setYear(Number(e.target.value))}>{years.map((y) => <option key={y} value={y}>{y - 1}–{String(y).slice(2)} / season {y}</option>)}</select>
            </label>
            {kind === "squads" || kind === "league" ? <label className="text-xs font-black uppercase text-slate-500">Minimum squad<input type="number" min={1} max={40} className={`${inputCls} ml-2 w-20`} value={minSquad} onChange={(e) => setMinSquad(Math.max(1, Math.min(40, Number(e.target.value) || 11)))} /></label> : null}
            {kind === "cash" && <label className="text-xs font-black uppercase text-slate-500">Bank balance today ($)<input type="number" inputMode="decimal" className={`${inputCls} ml-2 w-32`} value={opening} onChange={(e) => setOpening(e.target.value)} placeholder="optional" /></label>}
          </div>

          {acc && acc.kinds.length === 0 && (
            <p role="status" className="rounded-xl bg-amber-50 p-3 text-sm font-semibold text-amber-900">
              No reports are open to you here. Report access: {acc.why?.reports ? "yes" : "no"}; finance access: {acc.why?.finance ? "yes" : "no"}; your roles: {acc.why?.roles?.length ? acc.why.roles.join(", ") : "none found"}. Ask an administrator to check your access, or the Roles and Access settings.
            </p>
          )}

          {error && <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm font-semibold text-red-700">{error}</p>}

          {kind === "public" && <PublicFiguresPanel base={base} />}

          {kind === "access" && acc && (
            <section className={card}>
              <h3 className="font-black text-slate-800">Who can see each report</h3>
              <p className="mb-3 text-sm text-slate-600">Administrators and committee can open every report their access allows. The other roles are listed per report. {acc.canEdit ? "Open a report and choose Change to alter who sees it." : "Only administrators and committee can change these."}</p>
              <Table head={["Report", "Who can see it"]} rows={tabs.filter((t): t is Kind => t in LABEL && acc.kinds.includes(t)).map((t) => [<button key={t} className="font-black text-teal-700 underline" onClick={() => setKind(t)}>{LABEL[t]}</button>, <span key="w" className="block text-left font-normal text-slate-700">{acc.who[t] ?? ""}</span>])} empty="No reports to show." />
            </section>
          )}

          {kind === "other" && acc && (
            <ul className="grid gap-3 sm:grid-cols-2">
              {acc.others.map((o) => (
                <li key={o.href}><a href={o.href} className="flex h-full items-start gap-3 rounded-2xl border-2 border-slate-100 bg-white p-4 hover:border-teal-400"><span aria-hidden className="text-2xl">{o.icon}</span><span><span className="block font-black text-slate-800">{o.label}</span><span className="text-sm text-slate-600">{o.description}</span></span></a></li>
              ))}
            </ul>
          )}

          {kind !== "archive" && kind !== "public" && kind !== "other" && kind !== "access" && !error && (
            <>
              <div className="flex flex-wrap items-center gap-2 print:hidden">
                <a className="inline-flex items-center gap-1 rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-black text-slate-700 hover:border-teal-400" href={`${base}/report/${kind}?${qsYear}&format=csv`}><Download size={14} /> CSV</a>
                <a className="inline-flex items-center gap-1 rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-black text-slate-700 hover:border-teal-400" href={`${base}/report/${kind}?${qsYear}&format=xlsx`}><FileSpreadsheet size={14} /> Excel</a>
                <a className="inline-flex items-center gap-1 rounded-xl bg-teal-600 px-3 py-2 text-sm font-black text-white hover:bg-teal-700" href={`${base}/pack?${qsYear}`}><FileSpreadsheet size={14} /> Board pack (all reports)</a>
                <button className="inline-flex items-center gap-1 rounded-xl border-2 border-slate-200 bg-white px-3 py-2 text-sm font-black text-slate-700 hover:border-teal-400" onClick={() => window.print()}><Printer size={14} /> Print or save as PDF</button>
                <span className="ml-auto flex items-center gap-2">
                  <input aria-label="Name for the saved report" className={`${inputCls} w-44`} placeholder="Name it (e.g. AGM 2027)" value={label} maxLength={120} onChange={(e) => setLabel(e.target.value)} />
                  <button disabled={busy} className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-sm font-black text-white disabled:opacity-50" onClick={() => void save([kind])}>{busy ? <Loader2 size={14} className="animate-spin" /> : <Archive size={14} />} Save to archive</button>
                  <button disabled={busy} className="rounded-xl border-2 border-slate-200 px-3 py-2 text-sm font-black text-slate-700 disabled:opacity-50" onClick={() => void save()}>Save all</button>
                </span>
              </div>
              {acc?.who[kind] && <WhoCanSee kind={kind} acc={acc} base={base} onChanged={loadAccess} />}
              <div className="hidden print:block"><h1 className="text-xl font-black">{org}: {LABEL[kind]}, {year - 1}–{String(year).slice(2)}</h1></div>
              {data == null ? <div className="h-64 animate-pulse rounded-2xl bg-slate-200/70" /> : view(kind, data, true)}
            </>
          )}

          {kind === "archive" && !error && (open ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 rounded-2xl bg-amber-50 p-3 print:hidden">
                <span className="text-sm font-bold text-amber-900">Saved {when(open.snap.createdAt)}{open.snap.auto ? " (automatic monthly copy)" : ""}: {open.snap.title}. These figures are as they were then.</span>
                <a className="ml-auto text-sm font-black underline" href={`${base}/archive/${open.snap.snapshotId}?format=xlsx`}>Excel</a>
                <a className="text-sm font-black underline" href={`${base}/archive/${open.snap.snapshotId}?format=csv`}>CSV</a>
                <button className="text-sm font-black underline" onClick={() => window.print()}>Print</button>
                <button className="text-sm font-black underline" onClick={() => setOpen(null)}>Back to the list</button>
              </div>
              {view(open.snap.kind, open.data)}
            </div>
          ) : (
            <div className="space-y-4">
            <section className={card}>
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2"><h3 className="font-black text-slate-800">Saved reports</h3><p className="text-xs text-slate-500">A copy is saved automatically at the start of each month. Save your own before an AGM or board meeting.</p></div>
              <Table head={["Report", "Saved", "Year", "Type", ""]} empty="Nothing saved yet. Open a report and choose Save to archive."
                rows={snaps.map((s) => [s.title, when(s.createdAt), `${s.params.year - 1}–${String(s.params.year).slice(2)}`, s.auto ? "Monthly" : "Saved by hand", <button key="o" className="font-black text-teal-700 underline" onClick={() => void openSnap(s)}>Open</button>])} />
            </section>
            <ReportShareLinks base={base} snaps={snaps} />
            <ReportSchedules base={base} />
            </div>
          ))}
        </>
      )}
    </div>
  );
}

export default function Page() {
  return <Suspense fallback={<div className="h-64 animate-pulse rounded-2xl bg-slate-200/70" />}><Insights /></Suspense>;
}
