// app/(website)/clubs/[clubId]/members/page.tsx
// Members list page

import { Suspense } from "react";
import MembersList from "./MembersListClient";

import PageBanner from "@/components/clubs/PageBanner";
interface PageProps {
  params: Promise<{
    clubId: string;
  }>;
}

export default async function MembersPage({ params }: PageProps) {
  const { clubId } = await params;

  return (
    <div className="container mx-auto px-4 py-8">
      <PageBanner className="mb-8" title="Members" subtitle="Everyone in the club — players, coaches, umpires, committee and volunteers — with their teams and positions" />

      <Suspense fallback={<p className="text-slate-500">Loading members…</p>}>
        <MembersList clubId={clubId} />
      </Suspense>
    </div>
  );
}
