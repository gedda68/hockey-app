// A bar across the top of every page on the training site, so nobody mistakes it for the real thing.
import Link from "next/link";
import { isTrainingMode } from "@/lib/dbName";

export default function TrainingBanner() {
  if (!isTrainingMode()) return null;
  return (
    <div role="note" className="sticky top-0 z-[100] flex flex-wrap items-center justify-center gap-x-3 bg-amber-400 px-3 py-1.5 text-center text-xs font-black uppercase tracking-wide text-slate-900">
      <span>Training site: practise freely. Nothing here is real and nothing is sent.</span>
      <Link href="/admin/training-outbox" className="underline">See what would have been sent</Link>
    </div>
  );
}
