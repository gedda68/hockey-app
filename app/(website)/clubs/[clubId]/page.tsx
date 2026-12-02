import ClubPublicHome from "@/components/clubs/ClubPublicHome";
import { getPublicTenantForServerPage } from "@/lib/tenant/serverTenant";

export const dynamic = "force-dynamic";

export default async function ClubHubPage({
  params,
  searchParams,
}: {
  params: Promise<{ clubId: string }>;
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { clubId } = await params;
  const sp = await searchParams;
  const tenant = await getPublicTenantForServerPage(sp);
  return <ClubPublicHome clubKey={clubId} tenant={tenant} />;
}
