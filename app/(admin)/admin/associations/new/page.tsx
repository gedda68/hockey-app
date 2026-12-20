// app/(admin)/admin/associations/new/page.tsx
//
// Async server component — data fetching errors bubble up to the nearest
// error.tsx (app/(admin)/admin/associations/error.tsx), which Next.js renders
// automatically.  No try/catch JSX pattern (React anti-pattern under concurrent
// rendering — see X3 in the platform roadmap).

import AssociationForm from "@/components/admin/associations/AssociationForm";
import clientPromise from "@/lib/mongodb";

import BackLink from "@/components/ui/BackLink";
export const metadata = {
  title: "New Association | Hockey Admin",
  description: "Create a new hockey association",
};

export default async function NewAssociationPage() {
  const client = await clientPromise;
  const db = client.db();

  // Fetch all active associations to use as potential parents.
  // Any DB error propagates to associations/error.tsx automatically.
  const parentAssociations = await db
    .collection("associations")
    .find({ status: "active" })
    .sort({ level: 1, name: 1 })
    .limit(5000).toArray();

  // Serialise: only send what the client component needs (no _id / Date objects).
  const serializedParents = parentAssociations.map((a) => ({
    associationId: a.associationId,
    code:          a.code,
    name:          a.name,
    level:         a.level,
  }));

  return (
    <div className="min-h-screen bg-slate-50">
      {/* Back Button */}
      <div className="bg-white border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 py-4">
          <BackLink href="/admin/associations">Back to Associations</BackLink>
        </div>
      </div>

      {/* Main Content */}
      <div className="max-w-7xl mx-auto px-6 py-8">
        <AssociationForm parentAssociations={serializedParents} />
      </div>
    </div>
  );
}
