import { dbName } from "@/lib/dbName";
import { notFound, redirect } from "next/navigation";
import Link from "next/link";
import clientPromise from "@/lib/mongodb";
import { getSession } from "@/lib/auth/session";
import DivisionTeamOverviewClient from "@/components/admin/associations/DivisionTeamOverviewClient";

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

export default async function AssociationDivisionTeamsPage({
  params,
}: {
  params: Promise<{ associationId: string }>;
}) {
  const { associationId } = await params;
  const association = await getAssociation(associationId);
  if (!association) notFound();

  const session = await getSession();
  if (!session) {
    redirect(
      "/login?next=/admin/associations/" +
        encodeURIComponent(associationId) +
        "/division-teams",
    );
  }

  const sessionAssoc = session.associationId?.trim() || null;
  if (session.role !== "super-admin" && sessionAssoc && sessionAssoc !== associationId) {
    redirect(`/admin/associations/${encodeURIComponent(sessionAssoc)}/division-teams`);
  }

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
        <span className="font-bold text-[var(--brand-ink,#06054e)]">Teams &amp; divisions</span>
      </div>

      <BackLink href={`/admin/associations/${associationId}`}>Back to association</BackLink>

      <DivisionTeamOverviewClient
        associationId={associationId}
        associationName={association.name}
        primaryColor={primaryColor}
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
    title: `Teams & divisions | ${associationId} | Admin`,
  };
}
