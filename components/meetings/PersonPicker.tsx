"use client";

// Pick a member by typing a name or number. Used for nominee, nominator and seconder.

import { useEffect, useState } from "react";

export interface Person { memberId: string; name: string }

export default function PersonPicker({ value, onChange, placeholder }: { value: Person | null; onChange: (p: Person | null) => void; placeholder?: string }) {
  const [q, setQ] = useState("");
  const [found, setFound] = useState<Person[]>([]);
  const results = value || q.trim().length < 3 ? [] : found;
  useEffect(() => {
    if (value || q.trim().length < 3) return;
    const t = setTimeout(async () => {
      const r = await fetch(`/api/member/people-search?q=${encodeURIComponent(q.trim())}`, { credentials: "include" });
      setFound(r.ok ? (await r.json()).people ?? [] : []);
    }, 250);
    return () => clearTimeout(t);
  }, [q, value]);
  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-lg bg-emerald-50 px-3 py-2 text-sm">
        <span>{value.name}</span>
        <button type="button" className="text-xs underline" onClick={() => { onChange(null); setQ(""); }}>Change</button>
      </div>
    );
  }
  return (
    <div className="relative">
      <input autoComplete="off" name="member-search" data-lpignore="true" className="w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-sm" placeholder={placeholder ?? "Type a name or member number…"} value={q} onChange={(e) => setQ(e.target.value)} />
      {results.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-52 w-full overflow-auto rounded-lg border bg-white shadow-lg">
          {results.map((p) => (
            <li key={p.memberId}><button type="button" className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-100" onClick={() => onChange(p)}>{p.name} <span className="text-xs text-slate-400">{p.memberId}</span></button></li>
          ))}
        </ul>
      )}
    </div>
  );
}
