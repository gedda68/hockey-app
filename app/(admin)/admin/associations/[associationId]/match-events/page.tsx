// Admin: edit fixture match events (goals, cards, PSO, shootout, GK) — E6 follow-up.

import { dbName } from "@/lib/dbName";
import { notFound } from "next/navigation";
import Link from "next/link";
import clientPromise from "@/lib/mongodb";
import MatchEventsEditorClient from "@/components/admin/associations/MatchEventsEditorClient";

import BackLink from "@/components/ui/BackLink";
async function getAssociation(associationId: string) {
  const client = await clientPromise;
  const db = client.db(dbName());
  const association = await db
    .collection("associations")
    .findOne({ associationId });
  if (!association) return null;
  return {
    associationId: association.associationId as string,
    name: association.name as string,
    branding: (association.branding as { primaryColor?: string }) || {},
  };
}

export default async function AssociationMatchEventsPage({
  params,
  searchParams,
}: {
  params: Promise<{ associationId: string }>;
  searchParams: Promise<{ seasonCompetitionId?: string; fixtureId?: string }>;
}) {
  const { associationId } = await params;
  const sp = await searchParams;
  const association = await getAssociation(associationId);
  if (!association) notFound();

  const primaryColor = association.branding?.primaryColor || "#06054e";

  return (
    <div className="p-6 space-y-6">
      <div className="flex flex-wrap items-center gap-2 text-sm">
        <Link
          href="/admin/associations"
          className="font-bold text-slate-600 hover:text-[var(--brand-ink,#06054e)]"
        >
          Associations
        </Link>
        <span className="text-slate-400">/</span>
        <Link
          href={`/admin/associations/${associationId}`}
          className="font-bold text-slate-600 hover:text-[var(--brand-ink,#06054e)]"
        >
          {association.name}
        </Link>
        <span className="text-slate-400">/</span>
        <span className="font-bold text-[var(--brand-ink,#06054e)]">Match events</span>
      </div>

      <BackLink href={`/admin/associations/${associationId}`}>Back to association</BackLink>

      <MatchEventsEditorClient
        associationId={associationId}
        associationName={association.name}
        primaryColor={primaryColor}
        initialSeasonCompetitionId={sp.seasonCompetitionId?.trim() || null}
        initialFixtureId={sp.fixtureId?.trim() || null}
      />
    </div>
  );
}

export async function generateMetadata({
  params,
}: {
  params: Promise<{ associationId: string }>;
}) {
  const { associationId } = await params;
  return {
    title: `Match events | ${associationId} | Admin`,
  };
}
