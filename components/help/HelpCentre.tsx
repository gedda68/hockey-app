"use client";

// Help centre: search, then role guides. Opens on the guide for the signed-in person's role.
import { useEffect, useState } from "react";
import Link from "next/link";
import { GUIDES, guideForRole, searchHelp } from "@/lib/help/guides";
import ReportProblem from "@/components/ReportProblem";

export default function HelpCentre() {
  const [guideId, setGuideId] = useState("everyone");
  const [q, setQ] = useState("");
  useEffect(() => {
    void (async () => {
      const r = await fetch("/api/auth/me", { credentials: "include", cache: "no-store" }).catch(() => null);
      const d = r?.ok ? await r.json().catch(() => null) : null;
      const role = d?.user?.role ?? d?.role;
      if (role) setGuideId(guideForRole(role));
    })();
  }, []);

  const hits = searchHelp(q);
  const guide = GUIDES.find((g) => g.id === guideId) ?? GUIDES[0];
  const row = (title: string, body: string, href?: string, tag?: string) => (
    <li key={`${tag ?? ""}${title}`} className="rounded-2xl border-2 border-slate-100 bg-white p-4">
      <p className="font-black text-slate-900">{title}{tag ? <span className="ml-2 text-xs font-bold text-slate-500">{tag}</span> : null}</p>
      <p className="mt-1 text-sm text-slate-700">{body}</p>
      {href ? <Link href={href} className="mt-2 inline-block text-sm font-black text-[var(--brand-ink,#06054e)] underline">Open it</Link> : null}
    </li>
  );

  return (
    <div className="space-y-5">
      <label className="block text-sm font-bold text-slate-700">Search help
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="For example: availability, renew, report" className="mt-1 block w-full rounded-xl border-2 border-slate-300 bg-white px-3 py-2 text-base text-slate-900" />
      </label>

      {q.trim().length > 1 ? (
        hits.length ? <ul className="space-y-3">{hits.map((h) => row(h.item.title, h.item.body, h.item.href, h.guide.title))}</ul>
          : <p className="rounded-2xl bg-white p-5 text-sm font-semibold text-slate-600">Nothing matched. Try one word, or ask your club or association administrator.</p>
      ) : (
        <>
          <div role="tablist" aria-label="Guides" className="flex flex-wrap gap-2">
            {GUIDES.map((g) => (
              <button key={g.id} role="tab" aria-selected={g.id === guide.id} type="button" onClick={() => setGuideId(g.id)}
                className={`rounded-full px-3 py-1.5 text-xs font-black ${g.id === guide.id ? "bg-[var(--brand-frame,#06054e)] text-white" : "border-2 border-slate-200 bg-white text-slate-700"}`}>{g.title}</button>
            ))}
          </div>
          <p className="text-sm font-semibold text-slate-600">{guide.who}</p>
          <ul className="space-y-3">{guide.items.map((i) => row(i.title, i.body, i.href))}</ul>
        </>
      )}

      <div className="rounded-2xl bg-slate-50 p-4 text-sm text-slate-700">
        <p className="font-black text-slate-900">Still stuck?</p>
        <p>Ask your club or association administrator first. If something looks broken, <ReportProblem label="report a problem" className="font-black underline" />. Nobody legitimate will ask for your password.</p>
      </div>
    </div>
  );
}
