// Shared layout for association pages. When the association has set up its website (Admin → Website) the pages get
// its header, menu and sponsors; otherwise they render exactly as before.

import AssociationSiteBar from "@/components/website/associations/AssociationSiteBar";
import { loadAssociationSite } from "@/lib/public/associationSite";
import { getPublicAssociationById } from "@/lib/public/publicAssociation";

export default async function AssociationLayout({ children, params }: { children: React.ReactNode; params: Promise<{ associationId: string }> }) {
  const { associationId } = await params;
  const site = await loadAssociationSite(associationId);
  if (!site.customized) return <>{children}</>;
  const assoc = await getPublicAssociationById(associationId);
  const primary = assoc?.branding?.primaryColor?.trim() || "#06054e";
  const secondary = assoc?.branding?.secondaryColor?.trim() || "#090836";
  return (
    <>
      <AssociationSiteBar name={assoc?.name ?? "Association"} primary={primary} secondary={secondary} site={site} />
      {children}
      {site.sponsors.length > 0 && (
        <footer className="bg-slate-950 px-4 py-8 text-white md:px-8">
          <div className="mx-auto max-w-5xl">
            <p className="mb-3 text-[10px] font-black uppercase tracking-widest text-white/50">Our sponsors</p>
            <ul className="flex flex-wrap items-center gap-4">
              {site.sponsors.map((s, i) => {
                const inner = s.logoUrl
                  // eslint-disable-next-line @next/next/no-img-element
                  ? <img src={s.logoUrl} alt={s.name} className="h-12 w-auto max-w-[10rem] rounded-lg bg-white/95 object-contain p-1.5" />
                  : <span className="text-sm font-bold">{s.name}</span>;
                return <li key={`${s.name}-${i}`}>{s.url ? <a href={s.url} target="_blank" rel="noopener noreferrer sponsored">{inner}</a> : inner}</li>;
              })}
            </ul>
          </div>
        </footer>
      )}
    </>
  );
}
