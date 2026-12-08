// Association admins run their public website here: header picture, menu names, pages and sponsors.
"use client";

import { useParams } from "next/navigation";
import SiteEditor from "@/components/club-site/SiteEditor";

export default function AssociationWebsitePage() {
  const { associationId } = useParams<{ associationId: string }>();
  return <SiteEditor ownerType="association" id={associationId} backHref={`/admin/associations/${associationId}`} siteUrl={`/associations/${associationId}`} />;
}
