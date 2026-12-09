// The frame every association portal page sits in: Menu on the left, Next games above the page, news / events /
// nominations and the ladder on the right, club logos and a partners bar at the bottom. Only the page in the middle changes.

import NextGamesStrip from "@/components/website/home/NextGamesStrip";
import PortalFrameGate from "@/components/website/associations/PortalFrameGate";
import PortalMenu from "@/components/website/associations/PortalMenu";
import PortalRightRail from "@/components/website/associations/PortalRightRail";
import { PortalClubs, PortalPartnerBar, PortalRelated } from "@/components/website/associations/PortalFooter";
import { loadPortalFrameData } from "@/lib/public/portalFrame";
import { frameFrom } from "@/lib/brand/portalPalette";
import { portalMenu } from "@/lib/public/portalMenu";
import type { PublicTenantPayload } from "@/lib/tenant/portalHost";

const hex = (v?: string) => (v && /^#[0-9a-f]{6}$/i.test(v) ? v : "#06054e");

export default async function AssociationPortalFrame({ tenant, children }: { tenant: PublicTenantPayload; children: React.ReactNode }) {
  const data = await loadPortalFrameData(tenant);
  const directory = `/associations/${encodeURIComponent(tenant.id)}`;
  const primary = frameFrom(hex(tenant.primaryColor));
  return (
    <PortalFrameGate
      background={`linear-gradient(135deg, ${primary} 0%, ${primary}bf 55%, #0b1220 100%)`}
      top={<NextGamesStrip games={data.games} divisions={data.ladders.map((l) => l.label)} allHref="/competitions/matches" />}
      left={<PortalMenu items={portalMenu(directory)} />}
      right={<PortalRightRail news={data.news} events={data.events} nominations={data.nominations} ladders={data.ladders} />}
      bottom={
        <>
          <PortalClubs clubs={data.clubs} members={data.members} directoryHref={directory} />
          <PortalRelated related={data.related} />
          <PortalPartnerBar partners={tenant.partners ?? []} associationId={tenant.id} />
        </>
      }
    >
      {children}
    </PortalFrameGate>
  );
}
