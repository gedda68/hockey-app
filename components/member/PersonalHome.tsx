// The personal home screen: next game, what is owed, what needs an answer, messages, and every child together.
// Reads only the signed-in person's own information (and children they are recorded as a guardian of).
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { buildHome, isEmptyHome, type HomeView } from "@/lib/home/personal";
import type { FamilyView } from "@/lib/family/account";
import type { ComingUpItem } from "@/lib/comingUp/build";

const money = (c: number) => `$${(c / 100).toFixed(2)}`;
const when = (iso: string) => new Date(iso).toLocaleString("en-AU", { weekday: "short", day: "numeric", month: "short", hour: "numeric", minute: "2-digit", timeZone: "Australia/Brisbane" });
const card = "rounded-2xl border-2 p-4";

async function get<T>(url: string): Promise<T | null> {
  try { const r = await fetch(url, { credentials: "include" }); return r.ok ? ((await r.json()) as T) : null; } catch { return null; }
}

export default function PersonalHome() {
  const [state, setState] = useState<{ home: HomeView; hasFamily: boolean; family: FamilyView | null } | null>(null);
  useEffect(() => {
    let live = true;
    (async () => {
      const [family, up, chat] = await Promise.all([
        get<FamilyView>("/api/member/family-account"),
        get<{ upcoming: ComingUpItem[]; unread: number }>("/api/member/coming-up"),
        get<{ count: number }>("/api/member/chat/count"),
      ]);
      if (!live) return;
      const home = buildHome({ family, upcoming: up?.upcoming, unreadNotifications: up?.unread, unreadChat: chat?.count });
      setState({ home, hasFamily: (family?.people.length ?? 0) > 0, family });
    })();
    return () => { live = false; };
  }, []);

  if (!state || isEmptyHome(state.home, state.hasFamily)) return null;
  const { home } = state;

  return (
    <section aria-label="Your home screen" className="space-y-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <Link href={home.nextGame?.link ?? "/admin/coming-up"} className={`${card} border-slate-100 bg-white hover:shadow-md`}>
          <p className="text-xs font-black uppercase text-slate-500">Next game</p>
          {home.nextGame ? (
            <>
              <p className="mt-1 text-lg font-black text-[var(--brand-ink,#06054e)]">{when(home.nextGame.start)}</p>
              <p className="text-sm font-semibold text-slate-600">{home.nextGame.who ? `${home.nextGame.who}: ` : ""}{home.nextGame.title}</p>
            </>
          ) : <p className="mt-1 text-sm font-semibold text-slate-500">Nothing scheduled</p>}
        </Link>

        <Link href="/admin/my-fees" className={`${card} ${home.owing.totalCents > 0 ? "border-amber-300 bg-amber-50" : "border-emerald-200 bg-emerald-50"} hover:shadow-md`}>
          <p className="text-xs font-black uppercase text-slate-600">Owing</p>
          <p className="mt-1 text-2xl font-black text-[var(--brand-ink,#06054e)]">{money(home.owing.totalCents)}</p>
          {home.owing.byPerson.length > 1 && <p className="text-xs font-semibold text-slate-600">{home.owing.byPerson.map((p) => `${p.name} ${money(p.cents)}`).join(" · ")}</p>}
          {home.owing.totalCents > 0 ? <p className="text-xs font-black text-[var(--brand-ink,#06054e)] underline">Pay now</p> : <p className="text-xs font-semibold text-emerald-800">All paid up</p>}
        </Link>

        <div className={`${card} ${home.attention.length ? "border-amber-300 bg-amber-50" : "border-slate-100 bg-white"}`}>
          <p className="text-xs font-black uppercase text-slate-600">Needs your answer or signature</p>
          {home.attention.length === 0 ? <p className="mt-1 text-sm font-semibold text-slate-500">Nothing waiting</p> : (
            <ul className="mt-1 grid gap-1">
              {home.attention.slice(0, 4).map((a, i) => <li key={i}><Link href={a.link} className="text-sm font-bold text-amber-900 underline">{a.who}: {a.text}</Link></li>)}
              {home.attention.length > 4 && <li className="text-xs font-semibold text-slate-600">and {home.attention.length - 4} more (see Family Account)</li>}
            </ul>
          )}
        </div>

        <div className={`${card} ${home.messages.total ? "border-sky-300 bg-sky-50" : "border-slate-100 bg-white"}`}>
          <p className="text-xs font-black uppercase text-slate-600">Messages</p>
          <p className="mt-1 text-2xl font-black text-[var(--brand-ink,#06054e)]">{home.messages.total}</p>
          <p className="text-xs font-bold text-slate-700">
            <Link href="/admin/chat" className="underline">{home.messages.chat} chat</Link> · <Link href="/admin/notifications" className="underline">{home.messages.notifications} notices</Link>
          </p>
        </div>
      </div>

      {home.hasChildren && (
        <div className="rounded-2xl border-2 border-slate-100 bg-white p-4 shadow-sm">
          <div className="flex items-baseline justify-between"><h2 className="text-sm font-black uppercase text-slate-500">Your children</h2><Link href="/admin/family-account" className="text-xs font-black underline">Family account</Link></div>
          <div className="mt-2 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {home.children.map((c) => (
              <div key={c.memberId} className="rounded-xl border border-slate-100 p-3 text-sm font-semibold text-slate-700">
                <p className="font-black text-[var(--brand-ink,#06054e)]">{c.name}{c.age !== null ? <span className="ml-1 text-xs text-slate-500">{c.age}</span> : null}</p>
                <p>{c.teams.length ? c.teams.map((t) => t.name).join(", ") : c.mainClub ?? "Not registered"}</p>
                <p className="text-xs text-slate-600">{c.nextMatch ? `Next: ${when(c.nextMatch.start)}` : "No game scheduled"}</p>
                <p className="text-xs">{c.owingCents > 0 ? <span className="font-black text-amber-800">Owing {money(c.owingCents)}</span> : <span className="text-emerald-800">Paid up</span>}{c.waiting.length ? <span className="ml-2 font-black text-amber-800">{c.waiting.length} waiting</span> : null}</p>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
