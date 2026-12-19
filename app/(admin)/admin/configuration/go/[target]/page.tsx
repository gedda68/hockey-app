"use client";

// Sends the person to the right page for their own club or association (branding, website, fee schedule).

import { useEffect } from "react";
import { useParams, useRouter } from "next/navigation";
import { useAuth } from "@/lib/auth/AuthContext";

export default function GoPage() {
  const { target } = useParams<{ target: string }>();
  const { user } = useAuth();
  const router = useRouter();
  useEffect(() => {
    if (!user) return;
    const club = user.clubId || user.clubSlug;
    const assoc = user.associationId;
    const c = club ? encodeURIComponent(club) : "";
    const a = assoc ? encodeURIComponent(assoc) : "";
    const to =
      target === "branding" ? (c ? `/admin/clubs/${c}/branding` : a ? `/admin/associations/${a}/colors` : "/admin/clubs") :
      target === "website" ? (c ? `/admin/clubs/${c}/website` : a ? `/admin/associations/${a}/website` : "/admin/clubs") :
      target === "fee-schedule" ? (c ? `/admin/clubs/${c}/fees` : a ? `/admin/associations/${a}/fees` : "/admin/associations/fees") :
      "/admin/configuration";
    router.replace(to);
  }, [user, target, router]);
  return <p className="p-6 text-sm text-slate-500">Opening…</p>;
}
