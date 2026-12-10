"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import PageBanner from "@/components/clubs/PageBanner";
type SearchResult = {
  kind: "news" | "club" | "team" | "player";
  id: string;
  title: string;
  subtitle?: string;
  href: string;
};

function groupLabel(kind: SearchResult["kind"]): string {
  if (kind === "news") return "News";
  if (kind === "club") return "Clubs";
  if (kind === "player") return "Players";
  return "Teams";
}

export default function SearchClient({ initialQuery = "", clubKey }: { initialQuery?: string; /** On a club's own search page: that club only. */ clubKey?: string }) {
  const [q, setQ] = useState(initialQuery);
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const query = q.trim();
    if (query.length < 2) {
      setResults([]);
      setError(null);
      return;
    }

    const ctrl = new AbortController();
    const t = setTimeout(async () => {
      try {
        setLoading(true);
        setError(null);
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}${clubKey ? `&club=${encodeURIComponent(clubKey)}` : ""}`, {
          signal: ctrl.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = (await res.json()) as { results?: SearchResult[] };
        setResults(Array.isArray(data.results) ? data.results : []);
      } catch (e) {
        if ((e as any)?.name === "AbortError") return;
        setError("Search failed. Please try again.");
        setResults([]);
      } finally {
        setLoading(false);
      }
    }, 250);

    return () => {
      ctrl.abort();
      clearTimeout(t);
    };
  }, [q, clubKey]);

  const grouped = useMemo(() => {
    const m = new Map<SearchResult["kind"], SearchResult[]>();
    for (const r of results) {
      const arr = m.get(r.kind) ?? [];
      arr.push(r);
      m.set(r.kind, arr);
    }
    return m;
  }, [results]);

  return (
    <div className="min-h-screen bg-gradient-to-b from-slate-50 to-white">
      <div className="max-w-3xl mx-auto px-4 py-12">
        <PageBanner title="Search" subtitle={clubKey ? "Search this club's news, teams and players." : "Search news, clubs, teams, and players within this portal."} back={{ href: clubKey ? `/clubs/${encodeURIComponent(clubKey)}` : "/", label: "Home" }} />

        <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
          <label className="block text-xs font-black uppercase tracking-widest text-slate-500">
            Search
          </label>
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Type at least 2 characters…"
            className="mt-2 w-full rounded-xl border border-slate-200 bg-slate-50 px-4 py-3 text-slate-900 outline-none focus:border-[var(--brand-ink,#06054e)]/40 focus:ring-4 focus:ring-[var(--brand-ink,#06054e)]/10"
          />
          <div className="mt-2 text-xs text-slate-500">
            {loading ? "Searching…" : q.trim().length < 2 ? " " : `${results.length} result(s)`}
          </div>
        </div>

        {error ? (
          <p className="mt-6 text-sm text-red-600">{error}</p>
        ) : null}

        {q.trim().length >= 2 && !loading && results.length === 0 && !error ? (
          <p className="mt-6 text-sm text-slate-500">No results found.</p>
        ) : null}

        <div className="mt-8 space-y-10">
          {(["news", "club", "team", "player"] as const).map((kind) => {
            const rows = grouped.get(kind) ?? [];
            if (rows.length === 0) return null;
            return (
              <section key={kind}>
                <h2 className="text-[10px] font-black uppercase tracking-[0.3em] text-slate-500">
                  {groupLabel(kind)}
                </h2>
                <ul className="mt-3 space-y-2">
                  {rows.map((r) => (
                    <li key={`${r.kind}-${r.id}`}>
                      <Link
                        href={r.href}
                        className="block rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm hover:border-[var(--brand-ink,#06054e)]/30"
                      >
                        <div className="font-black text-slate-900">{r.title}</div>
                        {r.subtitle ? (
                          <div className="mt-1 text-xs text-slate-500">{r.subtitle}</div>
                        ) : null}
                      </Link>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
    </div>
  );
}

