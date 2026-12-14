"use client";

// A selected player's name on the public selected-teams page. Opens a pop-up with their bio; the page itself stays static.
import { useEffect, useRef, useState } from "react";
import BioSummary, { Avatar } from "@/components/website/BioSummary";
import type { PersonPageData } from "@/lib/people/personPage";

export default function RepPlayerButton({ memberId, name }: { memberId: string; name: string }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<PersonPageData | null>(null);
  const [state, setState] = useState<"idle" | "loading" | "missing">("idle");
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open || data) return;
    const ctrl = new AbortController();
    void (async () => {
      setState("loading");
      try {
        const r = await fetch(`/api/public/person/${encodeURIComponent(memberId)}`, { signal: ctrl.signal });
        if (!r.ok) { setState("missing"); return; }
        setData(((await r.json()) as { profile: PersonPageData }).profile); setState("idle");
      } catch (e) { if ((e as { name?: string })?.name !== "AbortError") setState("missing"); }
    })();
    return () => ctrl.abort();
  }, [open, data, memberId]);

  useEffect(() => {
    if (!open) return;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="truncate text-left text-sm font-bold text-slate-800 hover:underline focus-visible:underline">{name}</button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4" role="dialog" aria-modal="true" aria-label={`${name}, player bio`} onClick={(e) => { if (e.target === e.currentTarget) setOpen(false); }}>
          <div className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-gradient-to-br from-[var(--brand-frame,#06054e)] to-slate-900 p-6 text-white shadow-2xl">
            <div className="flex items-center gap-4">
              <Avatar name={name} photo={data?.photo} className="h-16 w-16 text-xl ring-2 ring-white/30" />
              <h2 className="min-w-0 flex-1 truncate text-2xl font-black">{name}</h2>
              <button ref={closeRef} type="button" onClick={() => setOpen(false)} className="rounded-full border border-white/20 px-4 py-1.5 text-xs font-black uppercase tracking-widest hover:bg-white/10">Close</button>
            </div>
            {state === "loading" && <p className="mt-6 text-sm text-white/60">Loading…</p>}
            {state === "missing" && <p className="mt-6 text-sm text-white/70">There is no public information to show for this person yet.</p>}
            {data && <BioSummary data={data} />}
            <p className="mt-6 text-xs text-white/50">Only public information is shown: teams selected for and published results.</p>
          </div>
        </div>
      )}
    </>
  );
}
