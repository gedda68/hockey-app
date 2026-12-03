"use client";

// One configuration group (lists, club, fees) as a page of cards.

import Link from "next/link";
import { useParams } from "next/navigation";
import PageHeader from "@/components/admin/PageHeader";
import { useAuth } from "@/lib/auth/AuthContext";
import { filterMenuForRole } from "@/app/(admin)/admin/global-config/menuConfig";

const GROUPS: Record<string, string> = { lists: "Lists", club: "Club Config", fees: "Fee Config" };

export default function ConfigurationGroupPage() {
  const { group } = useParams<{ group: string }>();
  const { user } = useAuth();
  const label = GROUPS[group];
  const scoped = (user?.scopedRoles ?? []).map((r) => (r as { role?: string }).role ?? "").filter(Boolean);
  const item = user && label ? filterMenuForRole(user.role, scoped).find((m) => m.label === label) : undefined;
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <PageHeader eyebrow="Configuration" title={label ?? "Configuration"} subtitle={item?.description} />
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {(item?.subItems ?? []).map((t) => (
          <Link key={t.label} href={t.href} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition hover:border-slate-400 hover:shadow">
            <div className="font-semibold text-slate-900">{t.icon} {t.label}</div>
            <p className="text-sm text-slate-600">{t.description}</p>
          </Link>
        ))}
      </div>
      {!item && <p className="text-sm text-slate-500">Nothing here is available for your role.</p>}
    </div>
  );
}
