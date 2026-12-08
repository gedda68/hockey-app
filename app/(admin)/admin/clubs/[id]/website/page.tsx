// Club admins run the public club website here (header picture, menu names, pages, sponsors).
"use client";

import { useParams } from "next/navigation";
import SiteEditor from "@/components/club-site/SiteEditor";

export default function ClubWebsitePage() {
  const { id } = useParams<{ id: string }>();
  return <SiteEditor ownerType="club" id={id} backHref={`/admin/clubs/${id}`} siteUrl={`/clubs/${id}`} />;
}
