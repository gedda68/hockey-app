"use client";

// Type-ahead list of divisions: click or type to narrow it, arrows and Enter to choose.

import { useId, useMemo, useState } from "react";
import { Search } from "lucide-react";
import { fuzzyMatch } from "@/lib/public/fuzzy";

export type DivisionOption = { id: string; label: string };

export default function DivisionCombobox({
  options, selectedId, onSelect, placeholder = "Find a division…",
}: {
  options: DivisionOption[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  placeholder?: string;
}) {
  const uid = useId();
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const shown = useMemo(() => options.filter((o) => fuzzyMatch(q, o.label)), [options, q]);
  const selected = options.find((o) => o.id === selectedId);
  const pick = (o: DivisionOption) => { onSelect(o.id); setQ(""); setOpen(false); setActive(0); };
  const onKey = (e: React.KeyboardEvent) => {
    if (e.key === "ArrowDown") { e.preventDefault(); setOpen(true); setActive((i) => Math.min(i + 1, shown.length - 1)); }
    else if (e.key === "ArrowUp") { e.preventDefault(); setActive((i) => Math.max(i - 1, 0)); }
    else if (e.key === "Enter" && open && shown[active]) { e.preventDefault(); pick(shown[active]); }
    else if (e.key === "Escape") setOpen(false);
  };
  return (
    <div className="relative">
      <label>
        <span className="sr-only">Search divisions</span>
        <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" aria-hidden />
        <input
          type="text" role="combobox" aria-expanded={open} aria-controls={`${uid}-list`} aria-autocomplete="list"
          aria-activedescendant={open && shown[active] ? `${uid}-opt-${active}` : undefined}
          value={q} autoComplete="off"
          onChange={(e) => { setQ(e.target.value); setOpen(true); setActive(0); }}
          onFocus={() => setOpen(true)} onBlur={() => setTimeout(() => setOpen(false), 120)} onKeyDown={onKey}
          placeholder={selected?.label ?? placeholder}
          className="w-full rounded-xl border-0 bg-white py-2.5 pl-9 pr-3 text-sm font-semibold text-slate-800 placeholder:text-slate-500 focus:outline-none focus:ring-2 focus:ring-[var(--brand-accent)]"
        />
      </label>
      {open && (
        <ul id={`${uid}-list`} role="listbox" aria-label="Divisions" className="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-xl bg-white py-1 text-slate-800 shadow-2xl">
          {shown.length === 0 ? (
            <li className="px-3 py-2 text-sm font-semibold text-slate-500">No division matches “{q}”.</li>
          ) : shown.map((o, i) => (
            <li
              key={o.id} id={`${uid}-opt-${i}`} role="option" aria-selected={o.id === selectedId}
              onMouseDown={(e) => { e.preventDefault(); pick(o); }} onMouseEnter={() => setActive(i)}
              className={`cursor-pointer px-3 py-2 text-sm font-bold ${i === active ? "bg-[var(--brand-accent)]/20 text-[var(--brand-ink)]" : ""} ${o.id === selectedId ? "text-[var(--brand-ink)]" : ""}`}
            >
              {o.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
