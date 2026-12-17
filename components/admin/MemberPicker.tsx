"use client";

// Find a member by name instead of typing an ID. Renders a search box and a hidden field (default name "memberId")
// holding the chosen member's ID, so it works inside a plain form. Only people the signed-in user may see are found.
import { useEffect, useRef, useState } from "react";

type Found = { memberId: string; name: string; detail: string };

export default function MemberPicker({ name = "memberId", required = false, placeholder = "Search by name", className = "" }: { name?: string; required?: boolean; placeholder?: string; className?: string }) {
  const [text, setText] = useState("");
  const [picked, setPicked] = useState<Found | null>(null);
  const [found, setFound] = useState<Found[]>([]);
  const [open, setOpen] = useState(false);
  const seq = useRef(0);

  useEffect(() => {
    const q = text.trim();
    if (picked || q.length < 2) return;
    const mine = ++seq.current;
    const t = setTimeout(() => {
      void (async () => {
        const r = await fetch(`/api/admin/members?search=${encodeURIComponent(q)}&limit=8`, { credentials: "include" }).catch(() => null);
        const j = r && r.ok ? await r.json().catch(() => null) : null;
        if (mine !== seq.current) return;
        const list = (Array.isArray(j?.members) ? j.members : []) as Record<string, any>[]; // eslint-disable-line @typescript-eslint/no-explicit-any
        setFound(list.map((m) => ({
          memberId: String(m.memberId),
          name: `${m.personalInfo?.firstName ?? m.firstName ?? ""} ${m.personalInfo?.lastName ?? m.lastName ?? ""}`.trim() || String(m.memberId),
          detail: [m.memberId, m.clubName ?? m.clubId].filter(Boolean).join(" · "),
        })));
        setOpen(true);
      })();
    }, 250);
    return () => clearTimeout(t);
  }, [text, picked]);

  return (
    <div className="relative">
      <input type="hidden" name={name} value={picked?.memberId ?? ""} required={required} />
      <input
        type="text" role="combobox" aria-expanded={open} aria-controls={`${name}-results`} aria-autocomplete="list" autoComplete="off" placeholder={placeholder}
        value={picked ? `${picked.name} (${picked.memberId})` : text} required={required && !picked}
        onChange={(e) => { setPicked(null); setText(e.target.value); if (e.target.value.trim().length < 2) setFound([]); }}
        onFocus={() => found.length && setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 150)}
        className={className}
      />
      {picked && <button type="button" onClick={() => { setPicked(null); setText(""); setFound([]); }} className="absolute right-2 top-1/2 -translate-y-1/2 text-xs font-bold text-slate-500" aria-label="Clear the chosen member">Clear</button>}
      {open && !picked && found.length > 0 && (
        <ul id={`${name}-results`} role="listbox" className="absolute z-20 mt-1 max-h-56 w-full overflow-auto rounded-lg border border-slate-200 bg-white shadow-lg">
          {found.map((m) => (
            <li key={m.memberId} role="option" aria-selected={false}>
              <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => { setPicked(m); setOpen(false); }} className="block w-full px-3 py-2 text-left text-sm hover:bg-slate-50">
                <span className="font-bold text-slate-800">{m.name}</span> <span className="text-xs text-slate-500">{m.detail}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && !picked && text.trim().length >= 2 && found.length === 0 && <p className="absolute z-20 mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs text-slate-500 shadow">No one found.</p>}
    </div>
  );
}
