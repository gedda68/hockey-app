import { dbName } from "@/lib/dbName";
import clientPromise from "@/lib/mongodb";
import AdminPitchCalendarClient from "@/components/admin/associations/AdminPitchCalendarClient";

import BackLink from "@/components/ui/BackLink";
type Props = { params: Promise<{ associationId: string }> };

export default async function AdminVenueCalendarPage({ params }: Props) {
  const { associationId } = await params;
  const client = await clientPromise;
  const db = client.db(dbName());
  const a = await db
    .collection("associations")
    .findOne({ associationId }, { projection: { name: 1 } });
  const associationName = String(a?.name ?? associationId);

  return (
    <div className="min-h-screen bg-slate-50 py-8 px-4">
      <div className="max-w-4xl mx-auto mb-6">
        <BackLink href={`/admin/associations/${encodeURIComponent(associationId)}`}>Association admin</BackLink>
      </div>
      <AdminPitchCalendarClient associationId={associationId} associationName={associationName} />
    </div>
  );
}
