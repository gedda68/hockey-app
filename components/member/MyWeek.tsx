// "Coming up" for the member dashboard: the next things in your calendar, what you have to pay and when, and your officiating record.
// Everything is the signed-in person's own; each block hides itself when it has nothing to say.
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import type { ComingUpItem } from "@/lib/comingUp/build";
import type { DuesView } from "@/lib/home/dues";
import type { Check } from "@/lib/home/checks";
import type { OfficiatingView } from "@/lib/members/officiatingStats";

const money = (c: number) => `$${(c / 100).toLocaleString("en-AU", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const when = (iso: string) => new Date(iso).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Australia/Brisbane" });
const dayText = (n: number) => (n < 0 ? `${-n} ${-n === 1 ? "day" : "days"} overdue` : n === 0 ? "Due today" : n === 1 ? "Due tomorrow" : `Due in ${n} days`);
const ICON: Record<string, string> = { match: "🏑", umpire: "🟨", training: "🎽", event: "📅", nomination: "📝" };
const card = "rounded-2xl border border-slate-100 bg-white p-5 shadow-sm";

async function get<T>(url: string): Promise<T | null> {
  try { const r = await fetch(url, { credentials: "include" }); return r.ok ? ((await r.json()) as T) : null; } catch { return null; }
}
function Stat({ label, season, all }: { label: string; season: number; all: number }) {
  return (
    <div>
      <p className="text-[11px] font-black uppercase tracking-wide text-slate-400">{label}</p>
      <p className="text-2xl font-black text-[var(--brand-ink,#06054e)]">{season} <span className="text-sm font-bold text-slate-400">this season</span></p>
      <p className="text-xs font-semibold text-slate-500">{all} all time</p>
    </div>
  );
}

export default function MyWeek() {
  const [up, setUp] = useState<ComingUpItem[] | null>(null);
  const [dues, setDues] = useState<DuesView | null>(null);
  const [off, setOff] = useState<OfficiatingView | null>(null);
  const [checks, setChecks] = useState<Check[]>([]);
  useEffect(() => {
    let live = true;
    (async () => {
      const [u, d, o, c] = await Promise.all([
        get<{ upcoming: ComingUpItem[] }>("/api/member/coming-up"),
        get<DuesView>("/api/member/my-dues"),
        get<OfficiatingView>("/api/member/my-officiating"),
        get<{ checks: Check[] }>("/api/member/my-checks"),
      ]);
      if (!live) return;
      setUp(u?.upcoming ?? []); setDues(d); setOff(o); setChecks(c?.checks ?? []);
    })();
    return () => { live = false; };
  }, []);

  const items = (up ?? []).filter((i) => i.kind !== "notification").slice(0, 6);
  const rows = dues?.rows ?? [];
  const showOff = !!off?.hasAny;
  if (!items.length && !rows.length && !showOff && !checks.length) return null;

  return (
    <section aria-label="Coming up" className="grid gap-4 lg:grid-cols-2">
      {checks.length > 0 && (
        <div className={`${card} border-amber-300 bg-amber-50 lg:col-span-2`}>
          <h2 className="mb-2 text-lg font-black text-amber-900">Needs sorting</h2>
          <ul className="space-y-1">
            {checks.map((c) => (
              <li key={c.key}><Link href={c.href} className="block rounded-xl p-2 hover:bg-amber-100"><span className={`block text-sm font-black ${c.level === "urgent" ? "text-red-800" : "text-amber-900"}`}>{c.title}</span><span className="block text-xs font-semibold text-slate-700">{c.detail}</span></Link></li>
            ))}
          </ul>
        </div>
      )}

      {items.length > 0 && (
        <div className={card}>
          <div className="mb-2 flex items-baseline justify-between"><h2 className="text-lg font-black text-[var(--brand-ink,#06054e)]">Coming up</h2><Link href="/admin/coming-up" className="text-xs font-black underline">See all</Link></div>
          <ul className="divide-y divide-slate-100">
            {items.map((i) => (
              <li key={i.id}>
                <Link href={i.link || "/admin/coming-up"} className="flex items-start gap-3 py-2 hover:bg-slate-50">
                  <span aria-hidden className="text-xl">{ICON[i.kind] ?? "•"}</span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-sm font-black text-slate-800">{i.title}{i.tag ? <span className="ml-2 rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black uppercase text-slate-600">{i.tag}</span> : null}</span>
                    <span className="block truncate text-xs font-semibold text-slate-500">{when(i.at)}{i.detail ? ` · ${i.detail}` : ""}</span>
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </div>
      )}

      {rows.length > 0 && dues && (
        <div className={`${card} ${dues.overdueCents > 0 ? "border-amber-300" : ""}`}>
          <div className="mb-2 flex items-baseline justify-between"><h2 className="text-lg font-black text-[var(--brand-ink,#06054e)]">Payments due</h2><Link href="/admin/my-fees" className="text-xs font-black underline">Pay or see all</Link></div>
          <p className="mb-2 text-sm font-semibold text-slate-600">
            {money(dues.totalCents)} to pay{dues.overdueCents > 0 ? <> · <span className="font-black text-red-700">{money(dues.overdueCents)} overdue</span></> : null}{dues.nextSevenDaysCents > 0 ? ` · ${money(dues.nextSevenDaysCents)} due in the next 7 days` : ""}
          </p>
          <ul className="divide-y divide-slate-100">
            {rows.map((r) => (
              <li key={r.key} className="flex items-center justify-between gap-3 py-1.5 text-sm">
                <span className="min-w-0"><span className="block truncate font-bold text-slate-800">{r.label}</span><span className={`block text-xs font-semibold ${r.overdue ? "text-red-700" : "text-slate-500"}`}>{dayText(r.inDays)}</span></span>
                <span className="shrink-0 font-black text-slate-900">{money(r.amountCents)}</span>
              </li>
            ))}
          </ul>
        </div>
      )}

      {showOff && off && (
        <div className={`${card} lg:col-span-2`}>
          <div className="mb-3 flex items-baseline justify-between"><h2 className="text-lg font-black text-[var(--brand-ink,#06054e)]">My officiating</h2><Link href="/admin/my-duties" className="text-xs font-black underline">My duties</Link></div>
          <div className="grid gap-4 sm:grid-cols-4">
            <Stat label="Matches umpired" season={off.season.umpired} all={off.allTime.umpired} />
            <Stat label="Technical appointments" season={off.season.technical} all={off.allTime.technical} />
            <div>
              <p className="text-[11px] font-black uppercase tracking-wide text-slate-400">Ahead</p>
              <p className="text-2xl font-black text-[var(--brand-ink,#06054e)]">{off.upcoming}</p>
              <p className="text-xs font-semibold text-slate-500">upcoming matches</p>
            </div>
            <div>
              <p className="text-[11px] font-black uppercase tracking-wide text-slate-400">Waiting for your reply</p>
              <p className={`text-2xl font-black ${off.awaitingReply + off.technicalAwaitingReply > 0 ? "text-amber-700" : "text-[var(--brand-ink,#06054e)]"}`}>{off.awaitingReply + off.technicalAwaitingReply}</p>
              <p className="text-xs font-semibold text-slate-500">{off.awaitingReply} umpiring · {off.technicalAwaitingReply} technical</p>
            </div>
          </div>
          {off.roles.length > 0 && <p className="mt-3 text-xs font-semibold text-slate-500">Most done: {off.roles.map((r) => `${r.label} (${r.count})`).join(", ")}</p>}
        </div>
      )}
    </section>
  );
}
