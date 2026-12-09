// Officials: umpires, coaches, selectors and other officials. Public information only; no names or contact details.

import type { Metadata } from "next";
import Link from "next/link";
import PublicPanel from "@/components/website/PublicPanel";
import { loadOfficialsCalls } from "@/lib/public/repPages";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Officials" };

const tile = "block rounded-2xl border border-slate-100 bg-slate-50/80 p-4 transition hover:border-[var(--brand-ink,#06054e)]/20 hover:bg-white hover:shadow-sm";

export default async function OfficialsPage() {
  const calls = await loadOfficialsCalls();
  return (
    <PublicPanel kicker="Officials" title="Officials" intro="Umpires, coaches, selectors and other officials keep the game running.">
      <div className="grid gap-3 sm:grid-cols-2">
        <Link href="/competitions/officials/umpire-allocations" className={tile}>
          <h2 className="font-black text-[var(--brand-ink,#06054e)]">Umpire allocations</h2>
          <p className="text-sm text-slate-600">See who is umpiring which matches.</p>
        </Link>
        <Link href="/my-umpiring" className={tile}>
          <h2 className="font-black text-[var(--brand-ink,#06054e)]">My umpiring</h2>
          <p className="text-sm text-slate-600">For officials: your availability, allocated matches and what you’re owed. Sign-in needed.</p>
        </Link>
        <Link href="/my-pay" className={tile}>
          <h2 className="font-black text-[var(--brand-ink,#06054e)]">My pay</h2>
          <p className="text-sm text-slate-600">What you have been paid and are still owed, for every association and club. Sign-in needed.</p>
        </Link>
        <Link href="/play" className={tile}>
          <h2 className="font-black text-[var(--brand-ink,#06054e)]">Become an official</h2>
          <p className="text-sm text-slate-600">New to umpiring or coaching? Start here.</p>
        </Link>
        <Link href="/representative" className={tile}>
          <h2 className="font-black text-[var(--brand-ink,#06054e)]">Representative pathway</h2>
          <p className="text-sm text-slate-600">Selectors, coaches and managers for representative teams.</p>
        </Link>
      </div>

      <div>
        <h2 className="mb-2 text-sm font-black uppercase tracking-widest text-[var(--brand-ink,#06054e)]">How it works</h2>
        <ul className="list-disc space-y-1 pl-5 text-sm text-slate-600">
          <li>Officials say when they’re available, and are only allocated when they are.</li>
          <li>Each allocation is accepted by the official, who is then paid for the matches they attend.</li>
          <li>An official can’t be given two matches at once, or matches too close together at different grounds.</li>
        </ul>
      </div>

      <div>
        <h2 className="mb-2 text-sm font-black uppercase tracking-widest text-[var(--brand-ink,#06054e)]">Open calls for officials</h2>
        {calls.length === 0 ? (
          <p className="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50 p-6 text-center text-sm font-bold text-slate-600">No calls for officials are open right now.</p>
        ) : (
          <ul className="space-y-2">
            {calls.map((c) => (
              <li key={c.windowId}>
                <Link href="/nominate" className={tile}>
                  <span className="block text-[10px] font-bold uppercase text-amber-600">Closes {new Date(c.closeDate).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}</span>
                  <span className="font-black text-slate-800">{c.title}</span>
                  <span className="block text-xs text-slate-500">{[c.role, c.scopeName].filter(Boolean).join(" · ")}</span>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </div>
    </PublicPanel>
  );
}
