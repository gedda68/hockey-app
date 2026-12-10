"use client";
// The public site's search box, on the same line and at the same height as the results ticker. It opens the search page.
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { useState } from "react";

/** `action` is the search page to open (a club site passes its own, so results stay within that club). */
export default function HeaderSearch({ action = "/search", placeholder = "Search news, clubs, teams, players" }: { action?: string; placeholder?: string }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  return (
    <form
      role="search"
      onSubmit={(e) => { e.preventDefault(); const v = q.trim(); router.push(v ? `${action}?q=${encodeURIComponent(v)}` : action); }}
      className="flex h-[42px] min-w-[10rem] basis-1/4 items-center gap-2 overflow-hidden rounded-2xl border border-white/90 bg-white/95 px-3 text-slate-800 shadow-[0_8px_30px_-8px_rgba(0,0,0,0.35)] ring-1 ring-black/10 backdrop-blur-md focus-within:ring-2 focus-within:ring-[var(--brand-ink,#06054e)]/40"
    >
      <Search className="h-4 w-4 shrink-0 text-slate-500" aria-hidden />
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value.slice(0, 80))}
        placeholder={placeholder}
        aria-label="Search this site"
        className="min-w-0 flex-1 bg-transparent text-sm font-semibold text-slate-800 outline-none placeholder:text-slate-400"
      />
    </form>
  );
}
