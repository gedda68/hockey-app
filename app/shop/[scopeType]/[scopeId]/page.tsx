// The public shop for a club or association: merchandise and event tickets.
import ShopFront from "@/components/shop/ShopFront";

export default async function ShopPage({ params }: { params: Promise<{ scopeType: string; scopeId: string }> }) {
  const { scopeType, scopeId } = await params;
  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <ShopFront scopeType={scopeType} scopeId={scopeId} />
    </main>
  );
}
