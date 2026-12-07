"use client";
// Two safety nets for people who work in more than one organisation or role, on every admin page:
//  • every confirmation ("Delete this?") also says who it will be done as, e.g. "Club Admin · Commercial HC";
//  • typing in a form marks the page as having unsaved edits, so the organisation switcher can warn first.
import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { useAuth } from "@/lib/auth/AuthContext";
import { useBrand } from "@/lib/contexts/BrandContext";
import { actingAsLabel, clearUnsaved, countsAsEdit, markUnsaved, withActingAs } from "@/lib/admin/unsavedEdits";

export default function ActingAsGuard() {
  const { user } = useAuth();
  const { brand } = useBrand();
  const pathname = usePathname();
  const label = user ? actingAsLabel(user.role, brand?.shortName || brand?.name) : "";

  useEffect(() => {
    if (!label) return;
    const original = window.confirm.bind(window);
    window.confirm = (message?: string) => original(withActingAs(String(message ?? ""), label));
    return () => { window.confirm = original; };
  }, [label]);

  useEffect(() => {
    const onInput = (e: Event) => { if (countsAsEdit(e.target)) markUnsaved(); };
    const onSubmit = () => clearUnsaved();
    document.addEventListener("input", onInput, true);
    document.addEventListener("submit", onSubmit, true);
    return () => { document.removeEventListener("input", onInput, true); document.removeEventListener("submit", onSubmit, true); };
  }, []);

  // A new page starts clean.
  useEffect(() => { clearUnsaved(); }, [pathname]);

  return null;
}
