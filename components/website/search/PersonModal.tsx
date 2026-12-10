"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { PersonProfile } from "@/lib/search/personProfile";

const day = (s: string | null) => (s ? new Date(s).toLocaleDateString("en-AU", { day: "numeric", month: "short", year: "numeric", timeZone: "Australia/Brisbane" }) : "Date to be confirmed");

/** The public information about one person from a search, in a pop-up. Esc, the close button or a click outside closes it. */
export default function PersonModal({ memberId, name, scopeQuery, onClose }: { memberId: string; name: string; scopeQuery: string; onClose: () => void }) {
  const [profile, setProfile] = useState<PersonProfile | null>(null);
  const [state, setState] = useState<"loading" | "ready" | "missing">("loading");
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    const ctrl = new AbortController();
    fetch(`/api/public/person/${encodeURIComponent(memberId)}${scopeQuery}`, { signal: ctrl.signal })
      .then(async (r) => (r.ok ? ((await r.json()) as { profile: PersonProfile }).profile : null))
      .then((p) => { setProfile(p); setState(p ? "ready" : "missing"); })
      .catch((e) => { if ((e as { name?: string })?.name !== "AbortError") setState("missing"); });
    return () => ctrl.abort();
  }, [memberId, scopeQuery]);

  useEffect(() => {
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow; document.body.style.overflow = "hidden";
    return () => { window.removeEventListener("keydown", onKey); document.body.style.overflow = prev; };
  }, [onClose]);

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-6" onMouseDown={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div role="dialog" aria-modal="true" aria-label={`${name}: public information`} className="flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-t-3xl bg-white shadow-2xl sm:rounded-3xl">
        <div className="flex items-start justify-between gap-4 bg-gradient-to-r from-[var(--brand-frame,#06054e)] to-slate-800 px-6 py-5 text-white">
          <div className="min-w-0">
            <h2 className="truncate text-2xl font-black">{profile?.name ?? name}</h2>
            {profile && profile.teams.length > 0 && <p className="mt-1 text-sm font-semibold text-white/80">{profile.teams.join(" · ")}</p>}
          </div>
          <button ref={closeRef} onClick={onClose} aria-label="Close" className="rounded-full bg-white/15 px-3 py-1 text-lg font-black hover:bg-white/25">×</button>
        </div>
        <div className="overflow-y-auto p-6">
          {state === "loading" && <p className="text-sm text-slate-500">Loading…</p>}
          {state === "missing" && <p className="text-sm text-slate-600">There is no public information to show for this person.</p>}
          {profile && (
            <div className="space-y-6">
              {profile.seasons.length === 0 && profile.games.length === 0 ? (
                <p className="text-sm text-slate-600">They are listed on a team, but no published matches name them yet.</p>
              ) : (
                <>
                  <div className="grid grid-cols-2 gap-3">
                    <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-black uppercase tracking-wide text-slate-500">Games played</p><p className="text-3xl font-black text-slate-900">{profile.totals.played}</p></div>
                    <div className="rounded-2xl bg-slate-50 p-4"><p className="text-xs font-black uppercase tracking-wide text-slate-500">Games coached or managed</p><p className="text-3xl font-black text-slate-900">{profile.totals.coached}</p></div>
                  </div>
                  {profile.seasons.length > 0 && (
                    <section>
                      <h3 className="text-xs font-black uppercase tracking-[0.2em] text-slate-500">Seasons</h3>
                      <ul className="mt-2 divide-y divide-slate-100 rounded-2xl border border-slate-200">
                        {profile.seasons.map((s) => (
                          <li key={`${s.season}|${s.competition}|${s.team}`} className="flex flex-wrap items-baseline justify-between gap-2 px-4 py-3">
                            <span className="font-black text-slate-900">{s.competition} <span className="font-semibold text-slate-500">{s.season}</span></span>
                            <span className="text-sm text-slate-600">{s.team}{s.played ? ` · played ${s.played}` : ""}{s.coached ? ` · ${s.roles.join(", ").toLowerCase() || "staff"} ${s.coached}` : ""}</span>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                  {profile.games.length > 0 && (
                    <section>
                      <h3 className="text-xs font-black uppercase tracking-[0.2em] text-slate-500">Recent matches <span className="font-semibold normal-case tracking-normal">· select one for the match centre</span></h3>
                      <ul className="mt-2 divide-y divide-slate-100 rounded-2xl border border-slate-200">
                        {profile.games.map((g) => (
                          <li key={`${g.fixtureId}-${g.role}`}>
                            <Link href={`/competitions/matches/${encodeURIComponent(g.fixtureId)}`} className="block px-4 py-3 text-sm hover:bg-slate-50 focus-visible:bg-slate-50 focus-visible:outline-none">
                              <div className="flex flex-wrap items-baseline justify-between gap-2">
                                <span className="font-black text-slate-900">{g.team} v {g.opponent}</span>
                                <span className="font-black text-slate-900">{g.score ?? ""}<span aria-hidden className="ml-2 text-slate-400">›</span></span>
                              </div>
                              <div className="text-xs text-slate-500">{day(g.date)} · {g.competition}{g.round ? ` · Round ${g.round}` : ""} · {g.role}{g.venue ? ` · ${g.venue}` : ""}</div>
                              <span className="sr-only">Open the match centre</span>
                            </Link>
                          </li>
                        ))}
                      </ul>
                    </section>
                  )}
                </>
              )}
              {profile.hasPlayerPage && <Link href={`/competitions/players/${encodeURIComponent(profile.memberId)}`} className="inline-block rounded-xl bg-[var(--brand-frame,#06054e)] px-4 py-2 text-xs font-black uppercase tracking-wide text-white">Full player page</Link>}
              <p className="text-xs text-slate-500">Only public information is shown: name, teams and published match results.</p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
