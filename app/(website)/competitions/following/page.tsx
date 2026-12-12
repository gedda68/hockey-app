import Link from "next/link";
import { getSession } from "@/lib/auth/session";
import FollowingClient from "@/components/follow/FollowingClient";
import PageBanner from "@/components/clubs/PageBanner";

export const dynamic = "force-dynamic";
export const metadata = { title: "Following | Hockey" };

export default async function FollowingPage() {
  const session = await getSession();
  return (
    <div className="min-h-screen bg-gradient-to-br from-[var(--brand-frame,#06054e)] via-slate-900 to-slate-800 px-4 py-10 md:px-8">
      <div className="mx-auto max-w-3xl text-white">
        <PageBanner
          title="Following"
          subtitle={<>Live goals and results for the teams, clubs, competitions, matches and players you follow.</>}
          back={{ href: "/competitions/my-fixtures", label: "My fixtures" }}
        />
        <div className="mt-6">
          {session?.memberId ? <FollowingClient /> : <p className="text-white/80">Please <Link className="underline" href="/login">sign in</Link> to follow teams and matches.</p>}
        </div>
      </div>
    </div>
  );
}
