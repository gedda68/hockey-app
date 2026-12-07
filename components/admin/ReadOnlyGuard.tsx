"use client";
/**
 * For a read-only (restricted) login: hides add / edit / save / delete style buttons inside the page content.
 * Anything marked data-keep-readonly stays. The server refuses the writes anyway; this stops the dead buttons.
 */
import { useEffect } from "react";
import { isMutatingLabel, READ_ONLY_KEEP_ATTR } from "@/lib/access/readOnlyUi";

export default function ReadOnlyGuard() {
  useEffect(() => {
    let off = () => {};
    let stopped = false;
    (async () => {
      try {
        const r = await fetch("/api/auth/me", { credentials: "include" });
        if (!r.ok) return;
        const d = await r.json();
        if (stopped || !d?.user?.readOnly) return;
        const sweep = () => {
          document.querySelectorAll<HTMLElement>("main button, main a[role='button'], main input[type='submit']").forEach((el) => {
            if (el.closest(`[${READ_ONLY_KEEP_ATTR}]`)) return;
            const label = el instanceof HTMLInputElement ? el.value : el.textContent || el.getAttribute("aria-label") || "";
            const hide = isMutatingLabel(label) || (el instanceof HTMLButtonElement && el.type === "submit" && !label.trim());
            if (hide && el.style.display !== "none") { el.style.display = "none"; el.setAttribute("data-readonly-hidden", "1"); }
          });
        };
        sweep();
        const mo = new MutationObserver(sweep);
        mo.observe(document.body, { childList: true, subtree: true });
        off = () => mo.disconnect();
      } catch { /* leave the page as it is */ }
    })();
    return () => { stopped = true; off(); };
  }, []);
  return null;
}
