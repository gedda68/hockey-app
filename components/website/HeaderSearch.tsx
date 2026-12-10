"use client";
// The public site's only search box. It sits on the same line as the results ticker, at exactly the same height, and
// always shows its results on the search page. The page itself has no second search box.
// It searches the club or association the person is on; the "Everywhere" choice searches the whole site.
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { Suspense, useState } from "react";
import { scopeFromPath, scopeFromQuery, searchTarget } from "@/lib/search/scope";

/** Same outer height as the results ticker (see HomeResultsTicker): one fixed value so the two always line up. */
export const HEADER_ROW_HEIGHT = "h-[42px]";
const SHELL = `${HEADER_ROW_HEIGHT} box-border min-w-[10rem] basis-1/4 shrink-0 overflow-hidden rounded-2xl border border-white/90 bg-white/95 text-slate-800 shadow-[0_8px_30px_-8px_rgba(0,0,0,0.35)] ring-1 ring-black/10 backdrop-blur-md`;

function Box({ action, placeholder, initial, initialEverywhere, local }: { action: string; placeholder: string; initial: string; initialEverywhere: boolean; local: boolean }) {
  const router = useRouter();
  const pathname = usePathname();
  const sp = useSearchParams();
  const [q, setQ] = useState(initial);
  const [everywhere, setEverywhere] = useState(initialEverywhere);
  // Path first (a club's page), then the search page's own address, else the site's own host.
  const scope = scopeFromPath(pathname) ?? scopeFromQuery(sp);
  const canChoose = local || !!scope;
  return (
    <form
      role="search"
      onSubmit={(e) => { e.preventDefault(); const v = q.trim(); router.push(v ? searchTarget(v, { scope, everywhere: canChoose && everywhere, fallbackAction: action }) : action); }}
      className={`${SHELL} flex items-center gap-2 px-3 focus-within:border-[var(--brand-ink,#06054e)]`}
    >
      <Search className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value.slice(0, 80))}
        placeholder={placeholder}
        aria-label="Search this site"
        className="m-0 h-full min-w-0 flex-1 appearance-none border-0 bg-transparent p-0 text-sm font-semibold leading-none text-slate-800 outline-none placeholder:text-slate-400"
      />
      {canChoose && (
        <select
          value={everywhere ? "all" : "here"}
          onChange={(e) => setEverywhere(e.target.value === "all")}
          aria-label="Where to search"
          className="m-0 h-7 shrink-0 rounded-lg border-0 bg-slate-100 px-2 text-xs font-bold text-slate-700 outline-none"
        >
          <option value="here">Here</option>
          <option value="all">Everywhere</option>
        </select>
      )}
    </form>
  );
}

function Synced(props: { action: string; placeholder: string; local: boolean }) {
  const sp = useSearchParams();
  const q = sp.get("q") ?? "";
  const all = sp.get("all") === "1";
  // Keyed on the address' own q and choice, so a new search from the results page, or going back, updates the box.
  return <Box key={`${q}|${all}`} {...props} initial={q} initialEverywhere={all} />;
}

/**
 * `local` is true on a club or association's own site: the box then offers "Here" (the default) or "Everywhere".
 * `action` is the search page to open when there is no club or association to stay within.
 */
export default function HeaderSearch({ action = "/search", placeholder = "Search news, clubs, teams, players", local = false }: { action?: string; placeholder?: string; local?: boolean }) {
  return (
    <Suspense fallback={<div className={`${SHELL}`} aria-hidden />}>
      <Synced action={action} placeholder={placeholder} local={local} />
    </Suspense>
  );
}
