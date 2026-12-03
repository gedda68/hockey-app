"use client";

// Configuration: one page that links to every list and setting an administrator can change.

import Link from "next/link";
import PageHeader from "@/components/admin/PageHeader";
import { useAuth } from "@/lib/auth/AuthContext";

interface Tile { href: string; icon: string; title: string; text: string; roles: string[] }
interface Group { heading: string; tiles: Tile[] }

const CLUB = ["super-admin", "association-admin", "assoc-committee", "club-admin", "club-committee", "registrar"];
const ASSOC = ["super-admin", "association-admin", "assoc-committee"];
const SUPER = ["super-admin"];

const groupsFor = (clubKey: string, assocKey: string): Group[] => [
  ...(clubKey ? [{
    heading: "Your club",
    tiles: [
      { href: `/admin/categories?clubId=${encodeURIComponent(clubKey)}`, icon: "🗂️", title: "Member drop-down lists", text: "Salutation, gender, relationship, state, membership type and role, status and insurers for your club's forms.", roles: CLUB },
      { href: `/admin/clubs/${encodeURIComponent(clubKey)}/edit`, icon: "🎨", title: "Club colours and branding", text: "Primary and secondary colours and logo used across your public site and admin pages.", roles: CLUB },
      { href: `/admin/clubs/${encodeURIComponent(clubKey)}/website`, icon: "🌐", title: "Club website", text: "Header, menu names, pages and sponsors.", roles: CLUB },
      { href: "/admin/fees", icon: "💰", title: "Fee schedule", text: "The fees members are charged by role and age.", roles: CLUB },
    ],
  }] : []),
  ...(assocKey ? [{
    heading: "Your association",
    tiles: [
      { href: `/admin/categories?clubId=${encodeURIComponent(assocKey)}`, icon: "🗂️", title: "Drop-down lists", text: "Your association's own lists for its forms.", roles: ASSOC },
      { href: `/admin/associations/${encodeURIComponent(assocKey)}/colors`, icon: "🎨", title: "Association colours", text: "Colours used across your association's public pages and admin.", roles: ASSOC },
    ],
  }] : []),
  {
    heading: "Association settings",
    tiles: [
      { href: "/admin/settings/fee-categories", icon: "💰", title: "Fee categories", text: "Fee category types.", roles: ASSOC },
      { href: "/admin/settings/committee-positions", icon: "👔", title: "Committee positions", text: "Committee role positions.", roles: ASSOC },
    ],
  },
  {
    heading: "Platform defaults (all clubs start from these)",
    tiles: [
      { href: "/admin/config/gender", icon: "👤", title: "Gender options", text: "Default gender list.", roles: SUPER },
      { href: "/admin/config/salutation", icon: "🎩", title: "Salutations", text: "Default name titles (Mr, Mrs and so on).", roles: SUPER },
      { href: "/admin/config/relationship-type", icon: "❤️", title: "Relationship types", text: "Default emergency-contact relationships.", roles: SUPER },
      { href: "/admin/config/membership-type", icon: "🎫", title: "Membership types", text: "Default membership categories.", roles: SUPER },
      { href: "/admin/config/member-roles", icon: "🏑", title: "Member roles", text: "Default member role types.", roles: SUPER },
    ],
  },
];

export default function ConfigurationPage() {
  const { user } = useAuth();
  const mine = new Set([user?.role ?? "", ...(user?.scopedRoles ?? []).map((r) => (r as { role?: string }).role ?? "")]);
  const groups = groupsFor(user?.clubId || user?.clubSlug || "", user?.associationId || "").map((g) => ({ ...g, tiles: g.tiles.filter((t) => t.roles.some((r) => mine.has(r))) })).filter((g) => g.tiles.length);

  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <PageHeader eyebrow="Configuration" title="Lists & colours" subtitle={`Every drop-down list and setting for ${user?.clubName ?? "your organisation"}, in one place. Each club and association has its own.`} />
      {groups.map((g) => (
        <section key={g.heading}>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500">{g.heading}</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            {g.tiles.map((t) => (
              <Link key={t.title} href={t.href} className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm transition hover:border-slate-400 hover:shadow">
                <div className="text-2xl">{t.icon}</div>
                <div className="mt-1 font-semibold text-slate-900">{t.title}</div>
                <p className="text-sm text-slate-600">{t.text}</p>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
