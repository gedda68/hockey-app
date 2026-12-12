import Link from "next/link";
import FollowingBadge from "@/components/follow/FollowingBadge";
import SidebarSubItem from "./SidebarSubItem";
import { hrefActive, itemActive } from "@/lib/admin/buildMenu";
import type { MenuItem } from "../global-config/menuConfig";

interface SidebarItemProps {
  item: MenuItem;
  pathname: string;
  search?: string;
  expandedMenus: string[];
  toggleMenu: (label: string) => void;
  expandedSubMenus: string[];
  toggleSubMenu: (label: string) => void;
  /** Tighter rows for items inside a collapsible group. */
  compact?: boolean;
}

export default function SidebarItem({
  item,
  pathname,
  search = "",
  expandedMenus,
  toggleMenu,
  expandedSubMenus,
  toggleSubMenu,
  compact = false,
}: SidebarItemProps) {
  const row = compact ? "px-4 py-2" : "px-6 py-3";
  const iconCls = compact ? "text-base" : "text-xl";
  const isActive = hrefActive(item.href, pathname, search) || (item.subItems ?? []).some((s) => itemActive(s, pathname, search));
  const childActive = (item.subItems ?? []).some((s) => itemActive(s, pathname, search));
  const hasSubItems = item.subItems && item.subItems.length > 0;
  const expanded = expandedMenus.includes(item.label) || childActive;

  return (
    <li>
      {/* If no subItems → make the whole row a Link */}
      {!hasSubItems ? (
        <Link
          href={item.href}
          className={`flex items-center justify-between ${row} cursor-pointer transition-colors ${
            isActive
              ? "bg-white/20 border-l-4 border-yellow-400"
              : "hover:bg-white/10"
          }`}
        >
          <div className="flex items-center gap-3 flex-1">
            <span className={iconCls}>{item.icon}</span>
            <span className={`font-bold ${compact ? "text-[13px]" : "text-sm"}`}>{item.label}</span>
            {item.liveBadge === "following" ? <FollowingBadge /> : null}
            {item.liveBadge === "chat" ? <FollowingBadge endpoint="/api/member/chat/count" label="unread messages" /> : null}
          </div>
        </Link>
      ) : (
        /* If has subItems → clicking expands */
        <div
          className={`flex items-center justify-between ${row} cursor-pointer transition-colors ${
            isActive
              ? "bg-white/20 border-l-4 border-yellow-400"
              : "hover:bg-white/10"
          }`}
          onClick={() => toggleMenu(item.label)}
        >
          <div className="flex items-center gap-3 flex-1">
            <span className={iconCls}>{item.icon}</span>
            <span className={`font-bold ${compact ? "text-[13px]" : "text-sm"}`}>{item.label}</span>
          </div>
          <span className="text-sm ml-2">{expanded ? "▼" : "▶"}</span>
        </div>
      )}

      {/* Render subItems */}
      {hasSubItems && expanded && (
        <ul className="bg-white/5">
          {(item.subItems ?? []).map((sub) => (
            <SidebarSubItem
              key={sub.label}
              item={sub}
              pathname={pathname}
              search={search}
              expandedSubMenus={expandedSubMenus}
              toggleSubMenu={toggleSubMenu}
            />
          ))}
        </ul>
      )}
    </li>
  );
}
