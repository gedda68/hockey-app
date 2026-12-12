import { dbName } from "@/lib/dbName";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import { userCanAccessAssociationResource } from "@/lib/auth/resourceAccessDb";
import AdRulesSettings from "@/components/admin/associations/AdRulesSettings";

export default async function NewsFlowdownPage({ params }: { params: Promise<{ associationId: string }> }) {
  const { associationId } = await params;
  const db = (await clientPromise).db(dbName());
  const association = await db.collection("associations").findOne({ associationId });
  if (!association) notFound();
  const session = await getSession();
  if (!session) redirect(`/login?next=/admin/associations/${encodeURIComponent(associationId)}/ad-rules`);
  if (!(await userCanAccessAssociationResource(session, associationId))) {
    const own = session.associationId?.trim();
    redirect(own ? `/admin/associations/${encodeURIComponent(own)}/ad-rules` : "/admin");
  }
  return (
    <div className="space-y-6 p-6">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link href={`/admin/associations/${associationId}`} className="font-bold text-slate-600 hover:text-[var(--brand-ink,#06054e)]">{association.name as string}</Link>
        <span className="text-slate-400">/</span>
        <span className="font-bold text-[var(--brand-ink,#06054e)]">Advertising rules</span>
      </div>
      <h1 className="text-2xl font-black text-[var(--brand-ink,#06054e)]">Advertising rules</h1>
      <p className="max-w-3xl text-sm font-semibold text-slate-600">Choose which kinds of sponsor are kept off every sponsor bar at and beneath your association.</p>
      <AdRulesSettings associationId={associationId} />
    </div>
  );
}
