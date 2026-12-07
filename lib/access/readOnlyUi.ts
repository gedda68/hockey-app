/**
 * Read-only screens: which controls change data.
 * A restricted (read-only) login can look but not change, so add / edit / save / delete controls are hidden for it.
 * The server already refuses the writes; this removes the buttons that would only produce an error.
 */
const MUTATING_VERBS = [
  "save", "add", "new", "edit", "create", "update", "delete", "remove", "record", "withdraw", "reject", "approve",
  "publish", "unpublish", "import", "upload", "send", "assign", "archive", "restore", "mark", "submit", "invite",
  "register", "deactivate", "activate", "reset", "revoke", "resend", "post", "schedule", "cancel", "confirm",
  "merge", "transfer", "generate", "enable", "disable", "connect", "disconnect", "clear", "lock", "unlock",
];
const RE = new RegExp(`^(\\+\\s*)?(${MUTATING_VERBS.join("|")})\\b`, "i");

/** Buttons that only change what is shown (filters, tabs, paging, closing a dialog) never count as writes. */
const SAFE = /^(cancel|close)\b|\b(filter|search|view|show|hide|print|export|download|next|previous|back)\b/i;

export function isMutatingLabel(label: string): boolean {
  const t = label.replace(/\s+/g, " ").trim();
  if (!t || t.length > 60) return false;
  if (/^(cancel|close)\b/i.test(t)) return false;
  if (SAFE.test(t) && !RE.test(t)) return false;
  return RE.test(t);
}
export const READ_ONLY_KEEP_ATTR = "data-keep-readonly";
