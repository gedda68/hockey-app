import FollowingClient from "@/components/follow/FollowingClient";

export const metadata = { title: "Following" };

export default function AdminFollowingPage() {
  return (
    <div className="mx-auto max-w-3xl p-4 md:p-8">
      <h1 className="text-2xl font-black text-slate-900">Following</h1>
      <p className="mt-1 text-sm text-slate-600">Live goals and results for the teams, clubs, competitions, matches and players you follow.</p>
      <div className="mt-5 rounded-3xl bg-slate-900 p-5">
        <FollowingClient />
      </div>
    </div>
  );
}
