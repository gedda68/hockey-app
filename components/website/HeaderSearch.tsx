"use client";
// The public site's only search box. It sits on the same line as the results ticker, at exactly the same height, and
// always shows its results on the search page. The page itself has no second search box.
import { useRouter, useSearchParams } from "next/navigation";
import { Search } from "lucide-react";
import { Suspense, useState } from "react";

/** Same outer height as the results ticker (see HomeResultsTicker): one fixed value so the two always line up. */
export const HEADER_ROW_HEIGHT = "h-[42px]";
const SHELL = `${HEADER_ROW_HEIGHT} box-border min-w-[10rem] basis-1/4 shrink-0 overflow-hidden rounded-2xl border border-white/90 bg-white/95 text-slate-800 shadow-[0_8px_30px_-8px_rgba(0,0,0,0.35)] ring-1 ring-black/10 backdrop-blur-md`;

function Box({ action, placeholder, initial }: { action: string; placeholder: string; initial: string }) {
  const router = useRouter();
  const [q, setQ] = useState(initial);
  return (
    <form
      role="search"
      onSubmit={(e) => { e.preventDefault(); const v = q.trim(); router.push(v ? `${action}?q=${encodeURIComponent(v)}` : action); }}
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
    </form>
  );
}

function Synced(props: { action: string; placeholder: string }) {
  const sp = useSearchParams();
  const q = sp.get("q") ?? "";
  // Keyed on the address' own q, so a new search from the results page, or going back, updates the box.
  return <Box key={q} {...props} initial={q} />;
}

/** `action` is the search page to open (a club site passes its own, so results stay within that club). */
export default function HeaderSearch({ action = "/search", placeholder = "Search news, clubs, teams, players" }: { action?: string; placeholder?: string }) {
  return (
    <Suspense fallback={<div className={`${SHELL}`} aria-hidden />}>
      <Synced action={action} placeholder={placeholder} />
    </Suspense>
  );
}
