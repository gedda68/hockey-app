"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";

const KINDS: { key: string; title: string }[] = [
  { key: "alcohol", title: "Alcohol" }, { key: "gambling", title: "Gambling and betting" }, { key: "tobacco", title: "Tobacco" }, { key: "vaping", title: "Vaping" },
];

export default function AdRulesSettings({ associationId }: { associationId: string }) {
  const [blocked, setBlocked] = useState<string[] | null>(null);
  const [saving, setSaving] = useState(false);
  const url = `/api/admin/associations/${encodeURIComponent(associationId)}/ad-rules`;

  useEffect(() => {
    fetch(url).then((r) => (r.ok ? r.json() : null)).then((d) => { if (d) setBlocked(d.blockedCategories ?? []); }).catch(() => undefined);
  }, [url]);

  async function toggle(key: string) {
    if (!blocked) return;
    const before = blocked;
    const next = blocked.includes(key) ? blocked.filter((k) => k !== key) : [...blocked, key];
    setBlocked(next);
    setSaving(true);
    const r = await fetch(url, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ blockedCategories: next }) }).catch(() => null);
    setSaving(false);
    if (r?.ok) toast.success("Advertising rules saved");
    else { setBlocked(before); toast.error("Couldn’t save that"); }
  }

  if (!blocked) return <p className="text-sm font-semibold text-slate-500">Loading…</p>;
  return (
    <div className="grid max-w-3xl gap-3">
      <p className="rounded-2xl border-2 border-slate-200 bg-slate-50 p-4 text-sm font-semibold text-slate-700">
        Whatever you choose, these four kinds of sponsor are <strong>never</strong> shown on public pages or to anyone under 18 or of unknown age.
        Ticking one below also keeps it off the sponsor bar for adults, for you and for every club and association beneath you.
      </p>
      {KINDS.map((k) => (
        <label key={k.key} className={`flex cursor-pointer items-center gap-4 rounded-2xl border-2 p-5 ${blocked.includes(k.key) ? "border-[var(--brand-ink,#06054e)] bg-slate-50" : "border-slate-200"}`}>
          <input type="checkbox" checked={blocked.includes(k.key)} disabled={saving} onChange={() => toggle(k.key)} className="h-5 w-5" />
          <span className="font-black text-[var(--brand-ink,#06054e)]">No {k.title.toLowerCase()} sponsors</span>
        </label>
      ))}
    </div>
  );
}
