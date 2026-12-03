"use client";

import { useEffect, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { ChevronDown, LogOut } from "lucide-react";
import SidebarItem from "../../app/(admin)/admin/components/SidebarItem";
import { useAuth } from "@/lib/auth/AuthContext";
import { activeGroupKey, buildMenuForUser, groupMenuBySection, MENU_SECTION_ICONS, PINNED_SECTIONS } from "@/lib/admin/buildMenu";
import { useBrand } from "@/lib/contexts/BrandContext";
import AdminPersonaSwitcher from "@/components/admin/AdminPersonaSwitcher";

// ── Component ─────────────────────────────────────────────────────────────────

export default function AdminSidebar() {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const { user, logout } = useAuth();
  const { brand: branding } = useBrand();

  const [expandedMenus, setExpandedMenus]       = useState<string[]>(["Representative"]);
  const [expandedSubMenus, setExpandedSubMenus] = useState<string[]>([]);
  const [mobileOpen, setMobileOpen]             = useState(false);

  const toggleMenu    = (label: string) =>
    setExpandedMenus((prev) =>
      prev.includes(label) ? prev.filter((i) => i !== label) : [...prev, label]
    );

  const toggleSubMenu = (label: string) =>
    setExpandedSubMenus((prev) =>
      prev.includes(label) ? prev.filter((i) => i !== label) : [...prev, label]
    );

  const handleLogout = async () => {
    await logout("home");
  };

  const visibleMenu  = groupMenuBySection(buildMenuForUser(user));
  const accent       = branding?.secondaryColor ?? "#FFD700";
  const ink          = branding?.primaryColor ?? "#06054e";

  // One group open at a time; moving to a page opens the group that holds it
  const [openGroup, setOpenGroup] = useState<string | null>(null);
  const activeKey = activeGroupKey(visibleMenu, pathname);
  useEffect(() => { setOpenGroup(activeKey); }, [activeKey]);
  const displayName  = user
    ? `${user.firstName || ""} ${user.lastName || ""}`.trim() || user.username
    : "Admin User";
  const displayRole  = user?.role
    ? user.role.replace(/-/g, " ").replace(/\b\w/g, (c) => c.toUpperCase())
    : "Admin";
  const initials     = user
    ? `${user.firstName?.[0] || ""}${user.lastName?.[0] || ""}`.toUpperCase() || "AU"
    : "AU";

  return (
    <>
      {/* Mobile Toggle */}
      <button
        className="md:hidden fixed top-4 left-4 z-[1000] bg-white/20 text-white px-3 py-2 rounded-lg"
        onClick={() => setMobileOpen(true)}
      >
        ☰
      </button>

      {/* Backdrop */}
      {mobileOpen && (
        <div
          className="fixed inset-0 bg-black/50 z-[900] md:hidden"
          onClick={() => setMobileOpen(false)}
        />
      )}

      {/* Sidebar */}
      <aside
        className={`
          fixed md:static
          top-0 left-0
          w-64 min-h-screen
          text-white
          flex flex-col
          z-[950]
          transform transition-transform duration-300
          ${mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}
        `}
        style={{ backgroundColor: branding?.primaryColor ?? "#06054e" }}
      >
        <div className="md:hidden flex justify-end border-b border-white/10 px-2 py-2">
          <button
            type="button"
            className="text-white/80 hover:text-white rounded-lg px-3 py-1.5 text-sm font-bold"
            onClick={() => setMobileOpen(false)}
            aria-label="Close menu"
          >
            ✕
          </button>
        </div>

        {/* Navigation: your organisation and the dashboard stay as links; everything else sits in collapsible groups */}
        <nav className="flex-1 overflow-y-auto pt-8 pb-4 md:pt-10" aria-label="Admin menu">
          {visibleMenu.map((group) => {
            const itemProps = { pathname, search, expandedMenus, toggleMenu, expandedSubMenus, toggleSubMenu };
            if (PINNED_SECTIONS.has(group.key)) {
              return (
                <ul key={group.key} className="mb-1 space-y-1">
                  {group.items.map((item) => <SidebarItem key={item.label} item={item} {...itemProps} />)}
                </ul>
              );
            }
            const open = openGroup === group.key;
            const isActive = activeKey === group.key;
            const panelId = `menu-group-${group.key}`;
            return (
              <div key={group.key} className="px-3 py-0.5">
                <button
                  type="button"
                  onClick={() => setOpenGroup(open ? null : group.key)}
                  aria-expanded={open}
                  aria-controls={panelId}
                  className="w-full flex items-center gap-2.5 rounded-xl px-3 py-2.5 text-left text-[13px] font-black uppercase tracking-wide transition-colors"
                  style={open
                    ? { backgroundColor: accent, color: ink }
                    : { backgroundColor: "rgba(255,255,255,0.10)", color: "#fff", boxShadow: isActive ? `inset 3px 0 0 ${accent}` : undefined }}
                >
                  <span aria-hidden="true" className="text-base">{MENU_SECTION_ICONS[group.key] ?? "📁"}</span>
                  <span className="flex-1 truncate">{group.label}</span>
                  <span className="text-[10px] font-bold opacity-70">{group.items.length}</span>
                  <ChevronDown size={14} className={`transition-transform ${open ? "rotate-180" : ""}`} aria-hidden="true" />
                </button>
                {open && (
                  <ul id={panelId} className="mt-1 mb-2 space-y-0.5 rounded-xl bg-black/10 py-1">
                    {group.items.map((item) => <SidebarItem key={item.label} item={item} compact {...itemProps} />)}
                  </ul>
                )}
              </div>
            );
          })}
        </nav>

        {/* Footer — persona switcher, user info + logout */}
        <div className="p-4 border-t border-white/10">
          <AdminPersonaSwitcher />
          <div className="flex items-center gap-3">
            <div
              className="w-9 h-9 rounded-full flex items-center justify-center font-black text-sm flex-shrink-0"
              style={{
                backgroundColor: branding?.secondaryColor ?? "#FFD700",
                color:           branding?.primaryColor   ?? "#06054e",
              }}
            >
              {initials}
            </div>
            <div className="flex-1 min-w-0">
              <div className="font-bold text-sm truncate">{displayName}</div>
              <div className="text-xs text-white/60 truncate">{displayRole}</div>
            </div>
          </div>
          <button
            onClick={handleLogout}
            className="mt-3 w-full flex items-center justify-center gap-2 px-4 py-2 bg-white/10 hover:bg-red-600 rounded-full text-xs font-black uppercase transition-colors"
          >
            <LogOut size={13} />
            Logout
          </button>
        </div>
      </aside>
    </>
  );
}
