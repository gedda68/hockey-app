"use client";
// Takes club and association staff to their own organisation's player draft page.

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useAuth } from "@/lib/auth/AuthContext";

const ASSOC = ["association-admin", "assoc-committee", "assoc-registrar", "assoc-competition"];

export default function DraftHubPage() {
  const { user } = useAuth();
  const router = useRouter();
  const role = user?.role ?? "";
  const clubRef = user?.clubSlug || user?.clubId;
  const target = user && !user.role.includes("super") ? (ASSOC.includes(role) && user.associationId ? `/admin/associations/${user.associationId}/draft` : clubRef ? `/admin/clubs/${clubRef}/draft` : null) : null;
  useEffect(() => { if (target) router.replace(target); }, [target, router]);
  return (
    <div className="p-8 text-sm font-semibold text-slate-600">
      {target ? "Taking you to your draft…" : <>Open an association from <Link className="underline" href="/admin/associations">the association list</Link> and choose Player draft.</>}
    </div>
  );
}
