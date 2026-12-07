// lib/admin/unsavedEdits.ts
// Whether the admin page in front of the person has form edits that haven't been saved, so switching organisation
// can warn first. Set by typing in a form field (see components/admin/ActingAsGuard.tsx), cleared by a save or by moving page.

let dirty = false;
export const markUnsaved = () => { dirty = true; };
export const clearUnsaved = () => { dirty = false; };
export const hasUnsavedEdits = () => dirty;

/** True for an input event that counts as an edit: inside a form, and not a search or filter box. */
export function countsAsEdit(el: unknown): boolean {
  const t = el as { closest?: (s: string) => unknown; type?: string; getAttribute?: (n: string) => string | null; tagName?: string } | null;
  if (!t || typeof t.closest !== "function") return false;
  const tag = String(t.tagName ?? "").toUpperCase();
  if (tag !== "INPUT" && tag !== "TEXTAREA" && tag !== "SELECT") return false;
  const type = String(t.type ?? "").toLowerCase();
  if (type === "search" || type === "button" || type === "submit" || type === "file") return false;
  if (t.getAttribute?.("role") === "searchbox" || t.getAttribute?.("data-no-dirty") != null) return false;
  return !!t.closest("form");
}

/** What a confirmation should say about who is acting, for example "Club Admin · Commercial HC". */
export function actingAsLabel(role: string, orgLabel: string | null | undefined): string {
  const r = role.split("-").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  return orgLabel ? `${r} · ${orgLabel}` : r;
}

/** A confirmation message with who it applies to added. Messages that already say it are left alone. */
export function withActingAs(message: string, label: string): string {
  // (the organisation switcher's own warning is already about who is acting)
  return message.includes(label) || message.includes("Switching will lose") ? message : `${message}\n\nThis will be done as ${label}.`;
}
