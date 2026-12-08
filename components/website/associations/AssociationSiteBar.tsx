// The association's own header and menu, shown once it has changed its site (header picture, menu names, pages, links).

import Link from "next/link";
import type { AssociationSite } from "@/lib/public/associationSite";

export default function AssociationSiteBar({ name, primary, secondary, site }: { name: string; primary: string; secondary: string; site: AssociationSite }) {
  return (
    <header
      className="relative text-white"
      style={{
        background: site.headerImageUrl
          ? `linear-gradient(135deg, ${primary}e6 0%, ${secondary}cc 100%), url(${JSON.stringify(site.headerImageUrl)}) center/cover`
          : `linear-gradient(135deg, ${primary} 0%, ${secondary} 100%)`,
      }}
    >
      <div className="mx-auto max-w-5xl px-4 pb-3 pt-6 md:px-8">
        <h1 className="text-2xl font-black md:text-3xl">{name}</h1>
        <nav aria-label="Association menu" className="mt-4 flex flex-wrap gap-2">
          {site.nav.map((n, i) => {
            const external = /^(https?:|mailto:|tel:)/i.test(n.href);
            const cls = "rounded-full border border-white/25 bg-white/10 px-3 py-1.5 text-xs font-black uppercase tracking-wide hover:bg-white/20";
            return external
              ? <a key={`${n.href}-${i}`} href={n.href} className={cls} {...(n.newTab ? { target: "_blank", rel: "noopener noreferrer" } : {})}>{n.label}</a>
              : <Link key={`${n.href}-${i}`} href={n.href} className={cls}>{n.label}</Link>;
          })}
        </nav>
      </div>
    </header>
  );
}
