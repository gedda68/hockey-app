"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

type Mode = "all" | "marked" | "off";
const CHOICES: { mode: Mode; title: string; body: string }[] = [
  { mode: "all", title: "All my news", body: "Every article you publish also shows on the sites of the clubs and associations beneath you. This is how it has always worked." },
  { mode: "marked", title: "Only articles I mark", body: "Only articles with “Also show on the sites below” ticked flow down. It is ticked by default, so untick it for articles meant for your own site." },
  { mode: "off", title: "None of it", body: "Your news appears on your own site only." },
];

export default function NewsFlowdownSettings({ associationId }: { associationId: string }) {
  const [mode, setMode] = useState<Mode | null>(null);
  const [saving, setSaving] = useState(false);
  const url = `/api/admin/associations/${encodeURIComponent(associationId)}/news-flowdown`;

  useEffect(() => {
    fetch(url).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d?.mode) setMode(d.mode); }).catch(() => undefined);
  }, [url]);

  async function save(next: Mode) {
    const before = mode;
    setMode(next);
    setSaving(true);
    const r = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ mode: next }) }).catch(() => null);
    setSaving(false);
    if (r?.ok) toast.success("News sharing saved");
    else { setMode(before); toast.error("Couldn’t save that"); }
  }

  if (!mode) return <p className="text-sm font-semibold text-slate-500">Loading…</p>;
  return (
    <div className="grid max-w-3xl gap-3" role="radiogroup" aria-label="What news flows down">
      {CHOICES.map((c) => (
        <label key={c.mode} className={`flex cursor-pointer items-start gap-4 rounded-2xl border-2 p-5 ${mode === c.mode ? "border-[var(--brand-ink,#06054e)] bg-slate-50" : "border-slate-200"}`}>
          <input type="radio" name="flowdown" checked={mode === c.mode} disabled={saving} onChange={() => save(c.mode)} className="mt-1 h-5 w-5" />
          <span><span className="block font-black text-[var(--brand-ink,#06054e)]">{c.title}</span><span className="block text-sm font-semibold text-slate-600">{c.body}</span></span>
        </label>
      ))}
      <p className="text-xs font-semibold text-slate-500">Clubs and associations beneath you can&apos;t change this, and their own news is never affected.</p>
    </div>
  );
}
