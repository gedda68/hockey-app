import { RETENTION_RULES, HOW_LABEL, type How } from "@/lib/retention/schedule";

const TONE: Record<How, string> = { automatic: "bg-emerald-100 text-emerald-700", reviewed: "bg-amber-100 text-amber-800", kept: "bg-slate-100 text-slate-700" };

export default function RetentionPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-4 p-4 md:p-6">
      <div>
        <h1 className="text-2xl font-black text-slate-900">How long we keep things</h1>
        <p className="text-sm text-slate-600">What is kept, for how long, and what happens at the end. Read from the same settings the clean-ups use. Records with a legal or safety reason to stay are never removed by these rules.</p>
      </div>
      <ul className="space-y-3">
        {RETENTION_RULES.map((r) => (
          <li key={r.id} className="rounded-2xl border-2 border-slate-100 bg-white p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-black text-slate-900">{r.what}</p>
              <span className={`rounded-full px-2.5 py-1 text-xs font-black ${TONE[r.how]}`}>{HOW_LABEL[r.how]}</span>
            </div>
            <p className="mt-1 text-sm font-bold text-slate-800">{r.keep}</p>
            <p className="mt-1 text-sm text-slate-600">{r.detail}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
