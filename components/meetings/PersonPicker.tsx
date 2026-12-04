"use client";

// Pick a member by typing a name or number. Used for nominee, nominator and seconder.

import { useEffect, useState } from "react";

export interface Person { memberId: string; name: string; current?: boolean; status?: string }

export default function PersonPicker({ value, onChange, placeholder, meetingId }: { value: Person | null; onChange: (p: Person | null) => void; placeholder?: string; meetingId?: string }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Person[]>([]);
  const [searched, setSearched] = useState("");
  const results = value || q.trim().length < 2 ? [] : found;
  useEffect(() => {
    if (value || q.trim().length < 2) return;
    let live = true;
    const t = setTimeout(() => {
      const url = `/api/member/meetings/people?q=${encodeURIComponent(q.trim())}${meetingId ? `&meetingId=${encodeURIComponent(meetingId)}` : ""}`;
      fetch(url, { credentials: "include" })
        .then((r) => (r.ok ? r.json() : { people: [] }))
        .then((d) => { if (live) { setFound(d.people ?? []); setSearched(q.trim()); } })
        .catch(() => { if (live) { setFound([]); setSearched(q.trim()); } });
    }, 250);
    return () => { live = false; clearTimeout(t); };
  }, [q, value, meetingId]);
  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm">
        <span>{value.name} <span className="text-xs text-slate-500">{value.memberId}</span>{value.current === false && <span className="ml-1 rounded bg-amber-100 px-1.5 text-xs text-amber-900">not financial</span>}</span>
        <button type="button" className="text-xs underline" onClick={() => { onChange(null); setQ(""); }}>Change</button>
      </div>
    );
  }
  return (
    <div className="relative">
      <input autoComplete="off" name="member-search" data-lpignore="true" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" placeholder={placeholder ?? "Type a name or member number…"} value={q} onChange={(e) => setQ(e.target.value)} />
      {!value && q.trim().length >= 2 && searched === q.trim() && results.length === 0 && (
        <p className="mt-1 text-xs text-amber-700">No member found with that name or number in this club.</p>
      )}
      {results.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-52 w-full overflow-auto rounded-lg border bg-white shadow-lg">
          {results.map((p) => (
            <li key={p.memberId}><button type="button" className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-100" onClick={() => onChange(p)}>{p.name} <span className="text-xs text-slate-400">{p.memberId}</span>{p.current === false && <span className="ml-1 rounded bg-amber-100 px-1.5 text-xs text-amber-900">{p.status}</span>}</button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
