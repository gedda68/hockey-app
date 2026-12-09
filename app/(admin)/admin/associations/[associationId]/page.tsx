// app/(admin)/admin/associations/[associationId]/page.tsx
// The association's portal: the same look as a club's (branded header, rounded cards, grouped sections), with what an
// association runs: tournaments and competitions, representative nominations, coach and selector calls, events.
import Link from "next/link";
import { notFound } from "next/navigation";
import { Building2, Calendar, ChevronRight, Edit, FileText, Trophy, Users } from "lucide-react";
import clientPromise from "@/lib/mongodb";
import { dbName } from "@/lib/dbName";
import { getSession } from "@/lib/auth/session";
import { userCanAccessAssociationResource } from "@/lib/auth/resourceAccessDb";
import { evaluateAdminRouteAccess } from "@/lib/auth/adminRouteAccess";
import { associationHubGroups } from "@/lib/admin/associationHub";
import PageHeader from "@/components/admin/PageHeader";
import BackLink from "@/components/ui/BackLink";
import NoAreaAccess from "@/components/admin/NoAreaAccess";

const LEVELS: Record<number, string> = { 0: "National", 1: "State", 2: "Regional", 3: "District" };

function Stat({ icon: Icon, label, value, href }: { icon: typeof Users; label: string; value: number | string; href: string }) {
  return (
    <Link href={href} className="rounded-2xl border border-slate-100 bg-white p-4 shadow-sm transition hover:border-[var(--brand-ink,#06054e)]/30 hover:shadow-md">
      <div className="flex items-center gap-2 text-xs font-black uppercase tracking-wide text-slate-500"><Icon size={14} />{label}</div>
      <div className="mt-1 text-3xl font-black text-[var(--brand-ink,#06054e)]">{value}</div>
    </Link>
  );
}

export default async function AssociationPortalPage({ params }: { params: Promise<{ associationId: string }> }) {
  const { associationId } = await params;
  const session = await getSession();
  if (!session) return notFound();
  if (session.role !== "super-admin" && !(await userCanAccessAssociationResource(session, associationId))) return <NoAreaAccess what="this association" />;

  const db = (await clientPromise).db(dbName());
  const association = await db.collection("associations").findOne({ associationId });
  if (!association) return notFound();

  const today = new Date().toISOString().split("T")[0];
  const [parent, childCount, clubCount, openWindows, draftWindows, tournaments, events] = await Promise.all([
    association.parentAssociationId ? db.collection("associations").findOne({ associationId: association.parentAssociationId }, { projection: { name: 1, associationId: 1 } }) : null,
    db.collection("associations").countDocuments({ parentAssociationId: associationId }),
    db.collection("clubs").countDocuments({ parentAssociationId: associationId }),
    db.collection("nomination_windows").countDocuments({ scopeType: "association", scopeId: associationId, status: "open", closeDate: { $gte: today } }),
    db.collection("nomination_windows").countDocuments({ scopeType: "association", scopeId: associationId, status: "draft" }),
    db.collection("rep_tournaments").countDocuments({ hostType: "association", hostId: associationId, endDate: { $gte: today } }),
    db.collection("events").countDocuments({ "organization.type": "association", "organization.id": associationId, deleted: { $ne: true }, startDate: { $gte: new Date() } }),
  ]);

  const role = session.role;
  const scoped = (session as { scopedRoles?: never[] }).scopedRoles ?? [];
  const groups = associationHubGroups(associationId)
    .map((g) => ({ ...g, links: g.links.filter((l) => evaluateAdminRouteAccess(l.href.split("?")[0], { role, scopedRoles: scoped }) === "allow") }))
    .filter((g) => g.links.length);

  const name = String(association.name ?? associationId);
  const level = LEVELS[Number(association.level ?? 0)] ?? `Level ${association.level}`;
  const aid = encodeURIComponent(associationId);

  return (
    <div className="mx-auto max-w-6xl space-y-6 p-4 pb-16 sm:p-6">
      {session.role === "super-admin" && <BackLink href="/admin/associations">Back to Associations</BackLink>}
      <PageHeader
        eyebrow={`${level} association`}
        title={name}
        subtitle={parent ? <>Reports to <Link className="underline" href={`/admin/associations/${encodeURIComponent(String(parent.associationId))}`}>{String(parent.name)}</Link></> : "Top of its hierarchy"}
        aside={
          <div className="flex flex-wrap gap-2">
            <Link href={`/admin/associations/${aid}/edit`} className="inline-flex items-center gap-2 rounded-xl bg-yellow-400 px-4 py-2.5 text-sm font-black text-[var(--brand-ink,#06054e)] hover:scale-[1.02]"><Edit size={16} />Edit details</Link>
            <Link href={`/admin/associations/${aid}/details`} className="inline-flex items-center gap-2 rounded-xl border-2 border-white/60 px-4 py-2.5 text-sm font-black hover:bg-white/15"><FileText size={16} />Full details</Link>
          </div>
        }
      />

      <div className="grid grid-cols-2 gap-3 md:grid-cols-5">
        <Stat icon={Building2} label="Clubs" value={clubCount} href="/admin/clubs" />
        <Stat icon={Users} label="Associations below" value={childCount} href="/admin/associations" />
        <Stat icon={Trophy} label="Tournaments ahead" value={tournaments} href="/admin/tournaments" />
        <Stat icon={FileText} label="Open nominations" value={openWindows} href="/admin/nomination-windows" />
        <Stat icon={Calendar} label="Events ahead" value={events} href={`/admin/associations/${aid}/events`} />
      </div>

      {draftWindows > 0 && (
        <div className="rounded-2xl border-2 border-amber-200 bg-amber-50 p-4 text-sm font-bold text-amber-900">
          {draftWindows} nomination window{draftWindows === 1 ? " is" : "s are"} still in draft. <Link className="underline" href="/admin/nomination-windows">Open the windows</Link> to publish {draftWindows === 1 ? "it" : "them"}.
        </div>
      )}

      {groups.map((g) => (
        <section key={g.key} className="rounded-[2rem] border border-slate-100 bg-white p-6 shadow-xl sm:p-8">
          <div className="mb-5 flex items-center gap-3">
            <div className="h-8 w-2 rounded-full bg-yellow-400" />
            <div>
              <h2 className="text-xl font-black text-[var(--brand-ink,#06054e)]">{g.title}</h2>
              <p className="text-sm font-bold text-slate-400">{g.blurb}</p>
            </div>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {g.links.map((l) => (
              <Link key={l.label} href={l.href} className="group flex items-start justify-between gap-3 rounded-2xl border-2 border-slate-100 bg-slate-50 p-4 transition hover:border-[var(--brand-ink,#06054e)] hover:bg-white">
                <span>
                  <span className="block text-sm font-black text-[var(--brand-ink,#06054e)]">{l.label}</span>
                  <span className="mt-0.5 block text-xs font-semibold text-slate-600">{l.desc}</span>
                </span>
                <ChevronRight size={18} className="mt-0.5 shrink-0 text-slate-400 group-hover:text-[var(--brand-ink,#06054e)]" />
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
