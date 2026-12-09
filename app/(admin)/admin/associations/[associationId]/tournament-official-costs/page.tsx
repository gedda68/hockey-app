import { dbName } from "@/lib/dbName";
import { notFound } from "next/navigation";
import Link from "next/link";
import clientPromise from "@/lib/mongodb";
import TournamentOfficialCostsPanel from "@/components/admin/associations/TournamentOfficialCostsPanel";
import BackLink from "@/components/ui/BackLink";

export default async function TechnicalRegisterPage({ params }: { params: Promise<{ associationId: string }> }) {
  const { associationId } = await params;
  const association = await (await clientPromise).db(dbName()).collection("associations").findOne({ associationId });
  if (!association) notFound();
  return (
    <div className="mx-auto max-w-4xl space-y-6 p-6">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link href="/admin/associations" className="font-bold text-slate-600 hover:text-[var(--brand-ink,#06054e)]">Associations</Link>
        <span className="text-slate-400">/</span>
        <Link href={`/admin/associations/${associationId}`} className="font-bold text-slate-600 hover:text-[var(--brand-ink,#06054e)]">{String(association.name)}</Link>
        <span className="text-slate-400">/</span>
        <span className="font-bold text-[var(--brand-ink,#06054e)]">Tournament official costs</span>
      </div>
      <BackLink href={`/admin/associations/${associationId}`}>Back to association</BackLink>
      <h1 className="text-2xl font-black text-[var(--brand-ink,#06054e)]">Tournament official costs</h1>
      <p className="text-sm font-semibold text-slate-500">What this association pays for its officials at tournaments: the daily fee, per diem, travel and accommodation. An official who is there for another association is that association&apos;s cost to pay.</p>
      <TournamentOfficialCostsPanel associationId={associationId} />
    </div>
  );
}

export async function generateMetadata({ params }: { params: Promise<{ associationId: string }> }) {
  const { associationId } = await params;
  return { title: `Tournament official costs | ${associationId} | Admin` };
}
