// lib/admin/quickAccess.ts
// The dashboard's Quick access: the same pages as the sidebar, grouped under the sidebar's headings. Staff see their
// organisation's pages first and their own pages (My ...) tucked away; a plain member sees their own pages as they are.
// Pure, so it can be tested.
import { groupMenuBySection } from "@/lib/admin/buildMenu";
import type { MenuItem } from "@/app/(admin)/admin/global-config/menuConfig";

const OWN = new Set(["personal", "participation"]);
const SKIP = new Set(["workspace", "overview"]);

export interface QuickGroup { key: string; label: string; items: MenuItem[] }

export function quickAccessGroups(menu: MenuItem[], isMember: boolean): { groups: QuickGroup[]; own: QuickGroup[] } {
  const items = menu.filter((i) => i.href && i.href !== "#" && i.href !== "/admin/dashboard");
  const all = groupMenuBySection(items).filter((g) => !SKIP.has(g.key) && g.items.length > 0);
  if (isMember) return { groups: all, own: [] };
  return { groups: all.filter((g) => !OWN.has(g.key)), own: all.filter((g) => OWN.has(g.key)) };
}
