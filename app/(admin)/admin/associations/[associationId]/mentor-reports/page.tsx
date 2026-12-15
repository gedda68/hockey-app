import { dbName } from "@/lib/dbName";
import { notFound } from "next/navigation";
import Link from "next/link";
import clientPromise from "@/lib/mongodb";
import MentorReportsClient from "@/components/admin/associations/MentorReportsClient";

export default async function MentorReportsPage({ params }: { params: Promise<{ associationId: string }> }) {
  const { associationId } = await params;
  const association = await (await clientPromise).db(dbName()).collection("associations").findOne({ associationId });
  if (!association) notFound();
  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link href="/admin/associations" className="font-bold text-slate-600">Associations</Link><span className="text-slate-400">/</span>
        <Link href={`/admin/associations/${associationId}`} className="font-bold text-slate-600">{String(association.name)}</Link><span className="text-slate-400">/</span>
        <span className="font-bold text-[var(--brand-ink,#06054e)]">Umpire mentor reports</span>
      </div>
      <div>
        <h1 className="text-2xl font-black text-[var(--brand-ink,#06054e)]">Umpire mentor reports</h1>
        <p className="text-sm font-semibold text-slate-600">Mentors rate each umpire out of 10 with feedback on what went well and what to work on. Mark mentors on the official register.</p>
      </div>
      <MentorReportsClient associationId={associationId} />
    </div>
  );
}
