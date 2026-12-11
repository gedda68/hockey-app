import { notFound } from "next/navigation";
import BackLink from "@/components/ui/BackLink";
import PublicFiguresStrip from "@/components/website/PublicFiguresStrip";
import { publicFigures } from "@/lib/insights/publicFigures";
import { getDatabase } from "@/lib/mongodb";
import { getPublicTenantForServerPage } from "@/lib/tenant/serverTenant";

export const dynamic = "force-dynamic";
export const metadata = { title: "This season in numbers" };

export default async function FiguresPage({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const tenant = await getPublicTenantForServerPage(await searchParams);
  if (!tenant || (tenant.kind !== "club" && tenant.kind !== "association")) notFound();
  const figures = await publicFigures(await getDatabase(), { type: tenant.kind, id: tenant.id });
  return (
    <div className="min-h-screen bg-gradient-to-br from-[var(--brand-frame,#06054e)] via-slate-900 to-slate-800 px-4 py-10 md:px-8">
      <div className="mx-auto max-w-5xl space-y-6">
        <BackLink tone="onDark" href="/">Back to home</BackLink>
        <h1 className="text-3xl font-black uppercase text-white">This season in numbers</h1>
        {figures.length ? <PublicFiguresStrip figures={figures} /> : <p className="text-white/70">No figures are published yet.</p>}
        <p className="text-xs text-white/60">Totals only. Small numbers are not shown, so no one can be picked out.</p>
      </div>
    </div>
  );
}
