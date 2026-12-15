import { dbName } from "@/lib/dbName";
import { notFound } from "next/navigation";
import Link from "next/link";
import clientPromise from "@/lib/mongodb";
import MatchReportsClient from "@/components/admin/associations/MatchReportsClient";

export default async function MatchReportsPage({ params }: { params: Promise<{ associationId: string }> }) {
  const { associationId } = await params;
  const association = await (await clientPromise).db(dbName()).collection("associations").findOne({ associationId });
  if (!association) notFound();
  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link href="/admin/associations" className="font-bold text-slate-600">Associations</Link><span className="text-slate-400">/</span>
        <Link href={`/admin/associations/${associationId}`} className="font-bold text-slate-600">{String(association.name)}</Link><span className="text-slate-400">/</span>
        <span className="font-bold text-[var(--brand-ink,#06054e)]">Umpire match reports</span>
      </div>
      <div>
        <h1 className="text-2xl font-black text-[var(--brand-ink,#06054e)]">Umpire match reports</h1>
        <p className="text-sm font-semibold text-slate-600">Reports are due 90 minutes after a match starts. Incident notes are private to the umpire and your officiating managers.</p>
      </div>
      <MatchReportsClient associationId={associationId} />
    </div>
  );
}
