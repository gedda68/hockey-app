"use client";

// Configuration overview: the three groups (Lists, Club Config, Fee Config) with everything inside them.

import Link from "next/link";
import PageHeader from "@/components/admin/PageHeader";
import { useAuth } from "@/lib/auth/AuthContext";
import { filterMenuForRole } from "@/app/(admin)/admin/global-config/menuConfig";

const NAMES = ["Lists", "Club Config", "Fee Config"];

export default function ConfigurationPage() {
  const { user } = useAuth();
  const scoped = (user?.scopedRoles ?? []).map((r) => (r as { role?: string }).role ?? "").filter(Boolean);
  const groups = user ? filterMenuForRole(user.role, scoped).filter((m) => NAMES.includes(m.label)) : [];
  return (
    <div className="mx-auto max-w-5xl space-y-6 p-4 sm:p-6">
      <PageHeader eyebrow="Configuration" title="Configuration" subtitle={`Lists, branding and fees for ${user?.clubName ?? "your organisation"}. Each club and association has its own.`} />
      {groups.map((g) => (
        <section key={g.label}>
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-slate-500"><Link href={g.href}>{g.icon} {g.label}</Link></h2>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {(g.subItems ?? []).map((t) => (
              <Link key={t.label} href={t.href} className="rounded-xl border border-slate-200 bg-white p-3 shadow-sm transition hover:border-slate-400 hover:shadow">
                <div className="font-semibold text-slate-900">{t.icon} {t.label}</div>
                <p className="text-sm text-slate-600">{t.description}</p>
              </Link>
            ))}
          </div>
        </section>
      ))}
    </div>
  );
}
