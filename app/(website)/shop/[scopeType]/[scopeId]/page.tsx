// The public shop for a club or association: merchandise and event tickets.
import ShopFront from "@/components/shop/ShopFront";

export default async function ShopPage({ params }: { params: Promise<{ scopeType: string; scopeId: string }> }) {
  const { scopeType, scopeId } = await params;
  return (
    <div className="mx-auto max-w-4xl rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100">
      <ShopFront scopeType={scopeType} scopeId={scopeId} />
    </div>
  );
}
