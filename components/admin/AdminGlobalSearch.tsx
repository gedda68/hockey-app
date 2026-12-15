// components/admin/AdminGlobalSearch.tsx — "Search everything": pages, people and clubs in one box (press / or Ctrl+K).
"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { useAuth } from "@/lib/auth/AuthContext";
import { buildMenuForUser } from "@/lib/admin/buildMenu";
import { clubHits, matchPages, memberHits, MIN_QUERY, type SearchHit } from "@/lib/admin/globalSearch";

const KIND_LABEL: Record<SearchHit["kind"], string> = { page: "Pages", member: "People", club: "Clubs" };

export default function AdminGlobalSearch({ light }: { light?: boolean }) {
  const { user } = useAuth();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const [remote, setRemote] = useState<SearchHit[]>([]);
  const [busy, setBusy] = useState(false);
  const [cursor, setCursor] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const menu = useMemo(() => buildMenuForUser(user), [user]);
  const query = q.trim();
  const pages = useMemo(() => (query.length >= MIN_QUERY ? matchPages(menu, query) : []), [menu, query]);
  const hits = useMemo(() => [...pages, ...remote], [pages, remote]);

  const close = useCallback(() => { setOpen(false); setQ(""); setRemote([]); setCursor(0); }, []);

  // / or Ctrl/Cmd+K opens the box.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null;
      const typing = !!t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable);
      if ((e.key === "k" && (e.ctrlKey || e.metaKey)) || (e.key === "/" && !typing)) { e.preventDefault(); setOpen(true); }
      if (e.key === "Escape") close();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close]);

  useEffect(() => { if (open) inputRef.current?.focus(); }, [open]);

  // People and clubs: asked of the same lists the admin screens use, so access and scope are already applied.
  useEffect(() => {
    if (!open || query.length < MIN_QUERY) return;
    const ctl = new AbortController();
    const t = setTimeout(() => {
      void (async () => {
        setBusy(true);
        try {
          const enc = encodeURIComponent(query);
          const [m, c] = await Promise.all([
            fetch(`/api/admin/members?search=${enc}&limit=5`, { signal: ctl.signal }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
            fetch(`/api/admin/clubs?search=${enc}&limit=4`, { signal: ctl.signal }).then((r) => (r.ok ? r.json() : null)).catch(() => null),
          ]);
          if (ctl.signal.aborted) return;
          setRemote([...memberHits(m?.members), ...clubHits(c?.clubs)]);
          setCursor(0);
        } finally {
          if (!ctl.signal.aborted) setBusy(false);
        }
      })();
    }, 250);
    return () => { clearTimeout(t); ctl.abort(); };
  }, [open, query]);

  const go = (h: SearchHit) => { close(); router.push(h.href); };

  const onInputKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setCursor((c) => Math.min(c + 1, hits.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setCursor((c) => Math.max(c - 1, 0)); }
    else if (e.key === "Enter" && hits[cursor]) { e.preventDefault(); go(hits[cursor]!); }
  };

  const shown = query.length >= MIN_QUERY ? hits : [];
  let lastKind = "";

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label="Search everything"
        title="Search everything (press /)"
        className={`rounded-lg p-2 transition-colors ${light ? "text-gray-700 hover:bg-black/10" : "text-white hover:bg-white/15"}`}
      >
        <Search className="h-5 w-5" />
      </button>
      {open && (
        <div className="fixed inset-0 z-[100] flex items-start justify-center bg-black/40 p-4 pt-[12vh]" onClick={close}>
          <div role="dialog" aria-label="Search everything" className="w-full max-w-xl overflow-hidden rounded-2xl bg-white shadow-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-3 border-b border-gray-200 px-4 py-3">
              <Search className="h-5 w-5 text-gray-400" />
              <input
                ref={inputRef}
                value={q}
                onChange={(e) => { setQ(e.target.value); setCursor(0); }}
                onKeyDown={onInputKey}
                placeholder="Search pages, people and clubs"
                aria-label="Search"
                className="w-full bg-transparent text-base text-gray-900 outline-none placeholder:text-gray-400"
              />
              <kbd className="rounded border border-gray-200 px-1.5 py-0.5 text-xs text-gray-500">Esc</kbd>
            </div>
            <div className="max-h-[55vh] overflow-y-auto p-2">
              {query.length < MIN_QUERY && <p className="px-3 py-6 text-center text-sm text-gray-500">Type at least two letters.</p>}
              {query.length >= MIN_QUERY && shown.length === 0 && <p className="px-3 py-6 text-center text-sm text-gray-500">{busy ? "Searching…" : "Nothing found."}</p>}
              {shown.map((h, i) => {
                const heading = h.kind !== lastKind ? KIND_LABEL[h.kind] : null;
                lastKind = h.kind;
                return (
                  <div key={h.key}>
                    {heading && <p className="px-3 pb-1 pt-3 text-xs font-bold uppercase tracking-wide text-gray-500">{heading}</p>}
                    <button
                      type="button"
                      onClick={() => go(h)}
                      onMouseEnter={() => setCursor(i)}
                      className={`flex w-full flex-col rounded-lg px-3 py-2 text-left ${i === cursor ? "bg-gray-100" : ""}`}
                    >
                      <span className="text-sm font-semibold text-gray-900">{h.title}</span>
                      {h.subtitle && <span className="text-xs text-gray-600">{h.subtitle}</span>}
                    </button>
                  </div>
                );
              })}
              {busy && shown.length > 0 && <p className="px-3 py-2 text-xs text-gray-500">Searching people and clubs…</p>}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
