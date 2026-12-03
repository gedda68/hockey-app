// The shopping cart for a club or association shop: check the order, enter details, then go to payment.
import ShopFront from "@/components/shop/ShopFront";

export default async function ShopCartPage({ params }: { params: Promise<{ scopeType: string; scopeId: string }> }) {
  const { scopeType, scopeId } = await params;
  return (
    <main className="mx-auto max-w-4xl px-4 py-8">
      <ShopFront scopeType={scopeType} scopeId={scopeId} mode="cart" />
    </main>
  );
}
