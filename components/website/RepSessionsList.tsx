// Upcoming trials / training / camps for the Representative pages (public details only).

import Link from "next/link";
import type { RepSession } from "@/lib/public/repPages";

const KIND: Record<RepSession["kind"], string> = { trial: "Trial", training: "Training", camp: "Camp" };

export default function RepSessionsList({ sessions, empty }: { sessions: RepSession[]; empty: string }) {
  if (sessions.length === 0) {
    return (
      <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 p-8 text-center">
        <p className="text-sm font-bold text-slate-600">{empty}</p>
        <Link href="/nominate" className="mt-4 inline-block rounded-full bg-yellow-400 px-5 py-2 text-xs font-black uppercase text-[var(--brand-ink,#06054e)] hover:bg-yellow-300">See open nominations</Link>
      </div>
    );
  }
  return (
    <ul className="space-y-3">
      {sessions.map((s) => {
        const start = new Date(s.startsAt), end = new Date(s.endsAt);
        const sameDay = start.toDateString() === end.toDateString();
        const day = start.toLocaleDateString("en-AU", { weekday: "long", day: "numeric", month: "long", timeZone: "Australia/Brisbane" });
        const time = (d: Date) => d.toLocaleTimeString("en-AU", { hour: "numeric", minute: "2-digit", timeZone: "Australia/Brisbane" });
        return (
          <li key={s.eventId} className="flex flex-col gap-3 rounded-2xl border border-slate-100 bg-slate-50/80 p-4 sm:flex-row sm:items-center">
            <div className="shrink-0 rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2 text-center text-white sm:w-28">
              <p className="text-[10px] font-black uppercase tracking-widest text-yellow-300">{KIND[s.kind]}</p>
              <p className="text-2xl font-black leading-none">{start.toLocaleDateString("en-AU", { day: "numeric", timeZone: "Australia/Brisbane" })}</p>
              <p className="text-[11px] font-bold uppercase">{start.toLocaleDateString("en-AU", { month: "short", timeZone: "Australia/Brisbane" })}</p>
            </div>
            <div className="min-w-0 flex-1">
              <p className="font-black text-slate-900">{s.title}</p>
              <p className="text-sm font-semibold text-slate-600">{day} · {time(start)}{sameDay ? ` – ${time(end)}` : ""}</p>
              {s.venue && <p className="text-sm text-slate-500">{s.venue}</p>}
              <p className="mt-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">{[s.ageGroup, s.windowTitle, s.scopeName].filter(Boolean).join(" · ")}</p>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
