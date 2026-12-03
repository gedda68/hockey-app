// The shopping cart for a club or association shop: check the order, enter details, then go to payment.
import ShopFront from "@/components/shop/ShopFront";

export default async function ShopCartPage({ params }: { params: Promise<{ scopeType: string; scopeId: string }> }) {
  const { scopeType, scopeId } = await params;
  return (
    <div className="mx-auto max-w-4xl rounded-3xl bg-white p-6 shadow-sm ring-1 ring-slate-100">
      <ShopFront scopeType={scopeType} scopeId={scopeId} mode="cart" />
    </div>
  );
}
