"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";

import PageBanner from "@/components/clubs/PageBanner";
import PersonModal from "@/components/website/search/PersonModal";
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

/** The results of a search typed in the header box. There is deliberately no second search box here. */
export default function SearchClient({ query = "", clubKey, assocKey, everywhere = false }: { query?: string; /** That club only. */ clubKey?: string; /** That association only. */ assocKey?: string; /** The whole site (the person chose "Everywhere"). */ everywhere?: boolean }) {
  const q = query;
  const [loading, setLoading] = useState(false);
  const [results, setResults] = useState<SearchResult[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<{ id: string; name: string } | null>(null);
  // The profile is looked up inside the same club or association as the search.
  const scopeQuery = everywhere ? "?all=1" : clubKey ? `?club=${encodeURIComponent(clubKey)}` : assocKey ? `?assoc=${encodeURIComponent(assocKey)}` : "";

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
        const res = await fetch(`/api/search?q=${encodeURIComponent(query)}${everywhere ? "&all=1" : clubKey ? `&club=${encodeURIComponent(clubKey)}` : assocKey ? `&assoc=${encodeURIComponent(assocKey)}` : ""}`, {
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
  }, [q, clubKey, assocKey, everywhere]);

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
        <PageBanner title="Results" />

        {error ? (
          <p className="mt-6 text-sm text-red-600">{error}</p>
        ) : null}

        {q.trim().length < 2 ? (
          <p className="mt-6 text-sm text-slate-500">Type at least 2 characters in the search box at the top of the page.</p>
        ) : loading ? (
          <p className="mt-6 text-sm text-slate-500">Searching…</p>
        ) : results.length === 0 && !error ? (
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
                      {r.kind === "player" ? (
                        <button type="button" onClick={() => setOpen({ id: r.id, name: r.title })} className="block w-full rounded-xl border border-slate-200 bg-white px-4 py-3 text-left shadow-sm hover:border-[var(--brand-ink,#06054e)]/30">
                          <div className="font-black text-slate-900">{r.title}</div>
                          {r.subtitle ? <div className="mt-1 text-xs text-slate-500">{r.subtitle}</div> : null}
                        </button>
                      ) : (
                        <Link href={r.href} className="block rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm hover:border-[var(--brand-ink,#06054e)]/30">
                          <div className="font-black text-slate-900">{r.title}</div>
                          {r.subtitle ? <div className="mt-1 text-xs text-slate-500">{r.subtitle}</div> : null}
                        </Link>
                      )}
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      </div>
      {open && <PersonModal memberId={open.id} name={open.name} scopeQuery={scopeQuery} onClose={() => setOpen(null)} />}
    </div>
  );
}

