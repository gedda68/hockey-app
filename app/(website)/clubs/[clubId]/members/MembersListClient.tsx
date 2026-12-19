// app/(website)/clubs/[clubId]/members/MembersList.tsx
// Updated to use config system for roles

"use client";

import { askConfirm } from "@/lib/ui/dialogs";
import { useState, useEffect } from "react";
import { useSearchParams } from "next/navigation";
import { getErrorMessage } from "@/lib/utils/errors";
import { toast } from "sonner";
import {
  User,
  Search,
  Plus,
  Edit,
  Trash2,
  ChevronLeft,
  ChevronRight,
  ChevronsLeft,
  ChevronsRight,
  X,
} from "lucide-react";
import Link from "next/link";

interface ConfigItem {
  _id?: string;
  configType: string;
  id: string;
  name: string;
  code?: string;
  description?: string | null;
  isActive: boolean;
  displayOrder: number;
  category?: string;
  icon?: string;
  color?: string;
  [key: string]: any;
}

interface Member {
  memberId: string;
  personalInfo: {
    firstName: string;
    lastName: string;
    displayName?: string;
    photoUrl?: string;
    dateOfBirth: string;
  };
  contact: {
    primaryEmail: string;
    mobile?: string;
  };
  roles: string[];
  membership: {
    status: string;
    membershipType: string;
  };
  /** Club teams the member is associated with (roster, staff or team sheets). */
  clubTeams?: { teamId: string; name: string; season: string | null; role: string }[];
  /** Positions held (committee, team staff, official roles). */
  positions?: string[];
}

interface MembersListProps {
  clubId: string;
}

type SortField = "name" | "memberId" | "membershipType" | "status";
type SortDirection = "asc" | "desc";

interface SortConfig {
  field: SortField;
  direction: SortDirection;
}

const PAGE_SIZES = [25, 50, 100, 0] as const; // 0 = all

// Role category colors
const ROLE_CATEGORY_COLORS: Record<string, string> = {
  Playing: "bg-blue-100 text-blue-700",
  Coaching: "bg-purple-100 text-purple-700",
  Administration: "bg-green-100 text-green-700",
  Official: "bg-orange-100 text-orange-700",
  Support: "bg-pink-100 text-pink-700",
  Volunteer: "bg-pink-100 text-pink-700",
  Other: "bg-slate-100 text-slate-700",
  Participant: "bg-yellow-100 text-yellow-700",
  Administrator: "bg-green-100 text-green-700",
};

// Get config display name from ID
function getConfigDisplayName(
  configId: string,
  configType: string,
  configItems: ConfigItem[],
): string {
  if (!configId) return "";

  // Handle prefixed IDs - strip common prefixes
  let lookupId = configId;
  const prefixes = ["provider-", "mtype-", "sal-", "gender-", "role-"];
  for (const prefix of prefixes) {
    if (configId.startsWith(prefix)) {
      lookupId = configId.substring(prefix.length);
      break;
    }
  }

  // Try to find config with the processed ID
  let config = configItems.find(
    (c) => c.configType === configType && c.id === lookupId,
  );

  // If not found with stripped prefix, try with original ID
  if (!config) {
    config = configItems.find(
      (c) => c.configType === configType && c.id === configId,
    );
  }

  return config?.name || configId;
}

// Get config color from ID and category
function getConfigColor(
  configId: string,
  configType: string,
  configItems: ConfigItem[],
): string {
  if (!configId) return "bg-slate-100 text-slate-700";

  // Handle prefixed IDs - strip common prefixes
  let lookupId = configId;
  const prefixes = ["provider-", "mtype-", "sal-", "gender-", "role-"];
  for (const prefix of prefixes) {
    if (configId.startsWith(prefix)) {
      lookupId = configId.substring(prefix.length);
      break;
    }
  }

  // Try to find config with the processed ID
  let config = configItems.find(
    (c) => c.configType === configType && c.id === lookupId,
  );

  // If not found with stripped prefix, try with original ID
  if (!config) {
    config = configItems.find(
      (c) => c.configType === configType && c.id === configId,
    );
  }

  // Fallback to category-based colors for role
  if (configType === "role" && config?.category) {
    return ROLE_CATEGORY_COLORS[config.category] || ROLE_CATEGORY_COLORS.Other;
  }

  return "bg-slate-100 text-slate-700";
}

export default function MembersList({ clubId }: MembersListProps) {
  const [members, setMembers] = useState<Member[]>([]);
  const [configItems, setConfigItems] = useState<ConfigItem[]>([]);
  const [filteredMembers, setFilteredMembers] = useState<Member[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const searchParams = useSearchParams();
  const [statusFilter, setStatusFilter] = useState<"all" | "active" | "inactive">(() => {
    const s = searchParams?.get("status");
    return s === "active" || s === "inactive" ? s : "all";
  });
  const [currentPage, setCurrentPage] = useState(1);
  const [pageSize, setPageSize] = useState<number>(0); // show all members by default
  const MEMBERS_PER_PAGE = pageSize || Number.MAX_SAFE_INTEGER;
  const [isLoading, setIsLoading] = useState(true);
  const [error, setError] = useState("");
  const [sortConfigs, setSortConfigs] = useState<SortConfig[]>([
    { field: "name", direction: "asc" },
  ]);

  // Multi-level sort
  const sortMembers = (membersToSort: Member[]): Member[] => {
    return [...membersToSort].sort((a, b) => {
      for (const sortConfig of sortConfigs) {
        let aValue: any;
        let bValue: any;

        switch (sortConfig.field) {
          case "name":
            aValue =
              `${a.personalInfo.lastName} ${a.personalInfo.firstName}`.toLowerCase();
            bValue =
              `${b.personalInfo.lastName} ${b.personalInfo.firstName}`.toLowerCase();
            break;
          case "memberId":
            aValue = a.memberId.toLowerCase();
            bValue = b.memberId.toLowerCase();
            break;
          case "membershipType":
            aValue = (a.membership.membershipType || "").toLowerCase();
            bValue = (b.membership.membershipType || "").toLowerCase();
            break;
          case "status":
            aValue = (a.membership.status || "").toLowerCase();
            bValue = (b.membership.status || "").toLowerCase();
            break;
          default:
            continue;
        }

        if (aValue < bValue) {
          return sortConfig.direction === "asc" ? -1 : 1;
        }
        if (aValue > bValue) {
          return sortConfig.direction === "asc" ? 1 : -1;
        }
      }
      return 0;
    });
  };

  // Calculate pagination
  const sortedMembers = sortMembers(filteredMembers);
  const totalPages = Math.ceil(sortedMembers.length / MEMBERS_PER_PAGE);
  const startIndex = (currentPage - 1) * MEMBERS_PER_PAGE;
  const endIndex = startIndex + MEMBERS_PER_PAGE;
  const currentMembers = sortedMembers.slice(startIndex, endIndex);

  useEffect(() => {
    const fetchData = async () => {
      setIsLoading(true);
      try {
        // Fetch members
        const membersRes = await fetch(`/api/clubs/${clubId}/members`);
        if (membersRes.status === 401) throw new Error("Please log in to see this club's members.");
        if (membersRes.status === 403) throw new Error("Your login doesn't have access to this club's members (needs club access with the club.members permission).");
        if (!membersRes.ok) throw new Error(`Couldn't load members (HTTP ${membersRes.status}).`);
        const membersData = await membersRes.json();

        setMembers(membersData);
        setFilteredMembers(membersData);

        // Try to fetch config items (optional - gracefully handle if not available)
        try {
          const configRes = await fetch(`/api/admin/config?activeOnly=true`);
          if (configRes.ok) {
            const configData = await configRes.json();
            setConfigItems(configData);
          } else {
            console.warn("Config API not available, will display raw values");
            setConfigItems([]);
          }
        } catch (configError) {
          console.warn(
            "Config API not available, will display raw values",
            configError,
          );
          setConfigItems([]);
        }
      } catch (err) {
        setError(getErrorMessage(err));
      } finally {
        setIsLoading(false);
      }
    };
    void fetchData();
  }, [clubId]);

  // Filter members with role search
  useEffect(() => {
    const byStatus = members.filter((m) => {
      if (statusFilter === "all") return true;
      const active = /^active$/i.test(m.membership?.status ?? "");
      return statusFilter === "active" ? active : !active;
    });
    if (!searchQuery.trim()) {
      setFilteredMembers(byStatus);
      setCurrentPage(1);
      return;
    }

    const query = searchQuery.toLowerCase();
    const filtered = byStatus.filter((member) => {
      const firstName = member.personalInfo.firstName?.toLowerCase() || "";
      const lastName = member.personalInfo.lastName?.toLowerCase() || "";
      const displayName = member.personalInfo.displayName?.toLowerCase() || "";
      const email = member.contact.primaryEmail?.toLowerCase() || "";
      const memberId = member.memberId?.toLowerCase() || "";
      const membershipType =
        member.membership.membershipType?.toLowerCase() || "";

      // Search in role names from config
      const memberRoleNames = member.roles
        .map((roleId) =>
          getConfigDisplayName(roleId, "role", configItems).toLowerCase(),
        )
        .join(" ");

      const teamNames = (member.clubTeams ?? []).map((t) => t.name.toLowerCase()).join(" ");
      const positions = (member.positions ?? []).join(" ").toLowerCase();

      return (
        teamNames.includes(query) ||
        positions.includes(query) ||
        firstName.includes(query) ||
        lastName.includes(query) ||
        displayName.includes(query) ||
        email.includes(query) ||
        memberId.includes(query) ||
        membershipType.includes(query) ||
        memberRoleNames.includes(query)
      );
    });

    setFilteredMembers(filtered);
    setCurrentPage(1);
  }, [searchQuery, members, configItems, statusFilter]);

  const handleDelete = async (memberId: string) => {
    if (!(await askConfirm("Are you sure you want to delete this member?"))) {
      return;
    }

    try {
      const res = await fetch(`/api/clubs/${clubId}/members/${memberId}`, {
        method: "DELETE",
      });

      if (!res.ok) throw new Error("Failed to delete member");

      setMembers(members.filter((m) => m.memberId !== memberId));
      toast.success("Member deleted successfully");
    } catch (err) {
      toast.error(getErrorMessage(err) || "Failed to delete member");
    }
  };

  const clearSearch = () => setSearchQuery("");

  // Multi-sort handlers
  const addSort = (field: SortField) => {
    setSortConfigs((current) => {
      const existingIndex = current.findIndex((s) => s.field === field);

      if (existingIndex === -1) {
        return [...current, { field, direction: "asc" }];
      } else if (current[existingIndex].direction === "asc") {
        const newConfigs = [...current];
        newConfigs[existingIndex] = { field, direction: "desc" };
        return newConfigs;
      } else {
        return current.filter((_, i) => i !== existingIndex);
      }
    });
    setCurrentPage(1);
  };

  const removeSort = (field: SortField) => {
    setSortConfigs((current) => current.filter((s) => s.field !== field));
  };

  const getSortConfig = (field: SortField) => {
    return sortConfigs.find((s) => s.field === field);
  };

  const getSortLabel = (field: SortField): string => {
    switch (field) {
      case "name":
        return "Name";
      case "memberId":
        return "ID";
      case "membershipType":
        return "Type";
      case "status":
        return "Status";
    }
  };

  // Pagination handlers
  const goToFirstPage = () => setCurrentPage(1);
  const goToLastPage = () => setCurrentPage(totalPages);
  const goToPreviousPage = () => setCurrentPage(Math.max(1, currentPage - 1));
  const goToNextPage = () =>
    setCurrentPage(Math.min(totalPages, currentPage + 1));
  const goToPage = (page: number) => setCurrentPage(page);

  const getPageNumbers = () => {
    const pages: (number | string)[] = [];
    const maxPagesToShow = 7;

    if (totalPages <= maxPagesToShow) {
      for (let i = 1; i <= totalPages; i++) {
        pages.push(i);
      }
    } else {
      pages.push(1);
      if (currentPage > 3) pages.push("...");
      const start = Math.max(2, currentPage - 1);
      const end = Math.min(totalPages - 1, currentPage + 1);
      for (let i = start; i <= end; i++) {
        pages.push(i);
      }
      if (currentPage < totalPages - 2) pages.push("...");
      if (totalPages > 1) pages.push(totalPages);
    }

    return pages;
  };

  if (isLoading) {
    return (
      <div className="flex items-center justify-center min-h-[400px]">
        <div className="animate-spin rounded-full h-16 w-16 border-b-4 border-[var(--brand-ink,#06054e)]"></div>
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-50 border-4 border-red-500 rounded-2xl p-6">
        <p className="text-red-800 font-bold">Error: {error}</p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Compact Search Bar with Sort Beside It */}
      <div className="bg-white rounded-[2rem] shadow-xl border border-slate-100 p-6">
        {/* Top Row: Search and Sort Side by Side */}
        <div className="flex flex-col lg:flex-row gap-3 items-start lg:items-center">
          {/* Search Bar - Limited Width */}
          <div className="w-full lg:w-80">
            <div className="relative">
              <Search
                className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400"
                size={16}
              />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search name, team, position..."
                className="w-full pl-9 pr-9 py-2 text-sm bg-slate-50 border-2 border-slate-200 rounded-xl outline-none font-bold focus:ring-2 ring-yellow-400 focus:border-yellow-400 transition-all"
              />
              {searchQuery && (
                <button
                  onClick={clearSearch}
                  className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-600 transition-colors"
                >
                  <X size={14} />
                </button>
              )}
            </div>
          </div>

          {/* Status filter */}
          <div className="flex rounded-xl border-2 border-slate-200 bg-slate-50 p-0.5 text-xs font-bold" role="group" aria-label="Membership status">
            {(["all", "active", "inactive"] as const).map((s) => (
              <button
                key={s}
                type="button"
                onClick={() => setStatusFilter(s)}
                aria-pressed={statusFilter === s}
                className={`rounded-lg px-3 py-1.5 capitalize transition ${
                  statusFilter === s ? "bg-[var(--brand-frame,#06054e)] text-white" : "text-slate-600 hover:bg-slate-200"
                }`}
              >
                {s}
              </button>
            ))}
          </div>

          {/* Sort Buttons - Beside Search */}
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-black text-slate-600 whitespace-nowrap">
              Sort:
            </span>
            {(
              ["name", "memberId", "membershipType", "status"] as SortField[]
            ).map((field) => {
              const config = getSortConfig(field);
              const isActive = !!config;
              const sortIndex = sortConfigs.findIndex((s) => s.field === field);

              return (
                <button
                  key={field}
                  onClick={() => addSort(field)}
                  className={`flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg font-bold transition-all text-xs ${
                    isActive
                      ? "bg-[var(--brand-frame,#06054e)] text-white"
                      : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                  }`}
                >
                  {isActive && sortIndex >= 0 && (
                    <span className="flex items-center justify-center w-4 h-4 rounded-full bg-white text-[var(--brand-ink,#06054e)] text-[10px] font-black">
                      {sortIndex + 1}
                    </span>
                  )}
                  {getSortLabel(field)}
                  {config && (
                    <span className="text-[10px]">
                      {config.direction === "asc" ? "↑" : "↓"}
                    </span>
                  )}
                </button>
              );
            })}
          </div>

          {/* Add Member Button */}
          <Link
            href={`/clubs/${clubId}/members/new`}
            className="flex items-center justify-center gap-2 px-5 py-2 bg-[var(--brand-frame,#06054e)] text-white rounded-xl font-black text-sm hover:bg-yellow-400 hover:text-[var(--brand-ink,#06054e)] transition-all whitespace-nowrap lg:ml-auto"
          >
            <Plus size={18} />
            Add Member
          </Link>
        </div>

        {/* Second Row: Active Sorts Pills (if multi-sort) */}
        {sortConfigs.length > 1 && (
          <div className="flex flex-wrap gap-1.5 items-center mt-3 pt-3 border-t border-slate-100">
            <span className="text-[10px] font-bold text-slate-500 uppercase">
              Active:
            </span>
            {sortConfigs.map((config, index) => (
              <div
                key={config.field}
                className="flex items-center gap-1 px-2 py-0.5 bg-yellow-100 text-yellow-800 rounded text-[11px] font-bold"
              >
                <span>{index + 1}.</span>
                <span>{getSortLabel(config.field)}</span>
                <span>{config.direction === "asc" ? "↑" : "↓"}</span>
                <button
                  onClick={() => removeSort(config.field)}
                  className="ml-0.5 hover:text-yellow-900"
                >
                  <X size={10} />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Stats Row */}
        <div className="mt-3 pt-3 border-t border-slate-100 flex items-center gap-3 text-xs font-bold text-slate-600">
          <span>
            {members.length} members · {members.filter((m) => /^active$/i.test(m.membership?.status ?? "")).length} active ·{" "}
            {members.filter((m) => !/^active$/i.test(m.membership?.status ?? "")).length} inactive
          </span>
          {filteredMembers.length !== members.length && (
            <span className="text-yellow-600">
              • Showing: {filteredMembers.length}
            </span>
          )}
          <label className="ml-auto flex items-center gap-2">
            <span>Show</span>
            <select
              value={pageSize}
              onChange={(e) => {
                setPageSize(Number(e.target.value));
                setCurrentPage(1);
              }}
              className="rounded-lg border-2 border-slate-200 bg-slate-50 px-2 py-1 font-bold"
            >
              {PAGE_SIZES.map((n) => (
                <option key={n} value={n}>
                  {n === 0 ? "All" : n}
                </option>
              ))}
            </select>
          </label>
          {totalPages > 1 && (
            <span className="text-slate-500">
              • Page {currentPage} of {totalPages}
            </span>
          )}
        </div>
      </div>

      {/* Members Grid */}
      {filteredMembers.length === 0 ? (
        <div className="bg-white rounded-[2rem] shadow-xl border border-slate-100 p-12 text-center">
          <User size={48} className="mx-auto text-slate-300 mb-4" />
          <h3 className="text-xl font-black text-slate-600 mb-2">
            {searchQuery ? "No members found" : "No members yet"}
          </h3>
          <p className="text-slate-500 font-bold mb-6">
            {searchQuery
              ? "Try adjusting your search terms"
              : "Get started by adding your first member"}
          </p>
          {searchQuery ? (
            <button
              onClick={clearSearch}
              className="px-6 py-3 bg-slate-100 text-slate-700 rounded-xl font-bold hover:bg-slate-200 transition-all"
            >
              Clear Search
            </button>
          ) : (
            <Link
              href={`/clubs/${clubId}/members/new`}
              className="inline-flex items-center gap-2 px-6 py-3 bg-[var(--brand-frame,#06054e)] text-white rounded-xl font-black hover:bg-yellow-400 hover:text-[var(--brand-ink,#06054e)] transition-all"
            >
              <Plus size={20} />
              Add First Member
            </Link>
          )}
        </div>
      ) : (
        <>
          <div className="overflow-hidden rounded-[2rem] border border-slate-100 bg-white shadow-xl">
            <div className="overflow-x-auto">
              <table className="w-full min-w-[900px] text-left text-base text-slate-800">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-xs font-black uppercase tracking-wider text-slate-500">
                    <th scope="col" className="py-3 pl-6 pr-3">Member</th>
                    <th scope="col" className="px-3 py-3">Status</th>
                    <th scope="col" className="px-3 py-3">Roles &amp; positions</th>
                    <th scope="col" className="px-3 py-3">Teams</th>
                    <th scope="col" className="py-3 pl-3 pr-6 text-right">Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {currentMembers.map((member) => {
                    const active = /^active$/i.test(member.membership?.status ?? "");
                    const positions = member.positions?.length
                      ? member.positions
                      : member.roles.map((r) => getConfigDisplayName(r, "role", configItems));
                    return (
                      <tr key={member.memberId} className="border-b border-slate-100 align-top hover:bg-slate-50/70">
                        <td className="py-3 pl-6 pr-3">
                          <div className="flex items-center gap-3">
                            {member.personalInfo.photoUrl ? (
                              <img
                                src={member.personalInfo.photoUrl}
                                alt=""
                                className="h-10 w-10 shrink-0 rounded-xl border border-slate-200 object-cover"
                              />
                            ) : (
                              <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-slate-100">
                                <User size={20} className="text-slate-400" />
                              </span>
                            )}
                            <div className="min-w-0">
                              <Link
                                href={`/clubs/${clubId}/members/${member.memberId}`}
                                className="block truncate font-black text-[var(--brand-ink,#06054e)] hover:underline"
                              >
                                {member.personalInfo.lastName}, {member.personalInfo.firstName}
                              </Link>
                              <span className="block text-xs font-bold text-slate-400">{member.memberId}</span>
                            </div>
                          </div>
                        </td>
                        <td className="px-3 py-3">
                          <span
                            className={`inline-block rounded-lg px-2 py-1 text-xs font-black ${
                              active ? "bg-green-100 text-green-700" : "bg-slate-100 text-slate-600"
                            }`}
                          >
                            {member.membership?.status || "Unknown"}
                          </span>
                          {member.membership?.membershipType && (
                            <span className="mt-1 block text-xs font-semibold text-slate-500">
                              {getConfigDisplayName(member.membership.membershipType, "membershipType", configItems)}
                            </span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          {positions.length ? (
                            <ul className="flex max-w-xs flex-wrap gap-1.5">
                              {positions.map((p) => (
                                <li key={p} className="rounded-lg bg-amber-100 px-2 py-0.5 text-xs font-bold text-amber-900">
                                  {p}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <span className="text-sm text-slate-400">—</span>
                          )}
                        </td>
                        <td className="px-3 py-3">
                          {member.clubTeams?.length ? (
                            <ul className="flex max-w-md flex-wrap gap-1.5">
                              {member.clubTeams.map((t) => (
                                <li key={t.teamId}>
                                  <Link
                                    href={`/clubs/${clubId}/teams/${encodeURIComponent(t.teamId)}`}
                                    className="inline-flex items-center gap-1 rounded-full bg-[var(--brand-frame,#06054e)] px-2.5 py-1 text-xs font-bold text-white hover:bg-[#1a1870]"
                                    title={`${t.name}${t.season ? ` (${t.season})` : ""} · ${t.role}`}
                                  >
                                    {t.name}
                                    {t.role !== "Player" ? <span className="text-yellow-300">· {t.role}</span> : null}
                                  </Link>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <span className="text-sm text-slate-400">No team</span>
                          )}
                        </td>
                        <td className="py-3 pl-3 pr-6">
                          <div className="flex justify-end gap-2">
                            <Link
                              href={`/clubs/${clubId}/members/${member.memberId}`}
                              className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-bold text-slate-700 hover:bg-slate-200"
                            >
                              View
                            </Link>
                            <Link
                              href={`/clubs/${clubId}/members/${member.memberId}/edit`}
                              className="inline-flex items-center gap-1 rounded-lg bg-yellow-400 px-3 py-1.5 text-xs font-bold text-[var(--brand-ink,#06054e)] hover:bg-yellow-500"
                            >
                              <Edit size={14} /> Edit
                            </Link>
                            <button
                              onClick={() => handleDelete(member.memberId)}
                              className="rounded-lg bg-red-500 px-2.5 py-1.5 text-white hover:bg-red-600"
                              aria-label={`Delete ${member.personalInfo.firstName} ${member.personalInfo.lastName}`}
                            >
                              <Trash2 size={14} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </div>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="bg-white rounded-[2rem] shadow-xl border border-slate-100 p-6">
              <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="text-sm font-bold text-slate-600">
                  Showing {startIndex + 1} to{" "}
                  {Math.min(endIndex, sortedMembers.length)} of{" "}
                  {sortedMembers.length} members
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={goToFirstPage}
                    disabled={currentPage === 1}
                    className={`p-2 rounded-xl font-bold transition-all ${
                      currentPage === 1
                        ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    <ChevronsLeft size={20} />
                  </button>

                  <button
                    onClick={goToPreviousPage}
                    disabled={currentPage === 1}
                    className={`p-2 rounded-xl font-bold transition-all ${
                      currentPage === 1
                        ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    <ChevronLeft size={20} />
                  </button>

                  <div className="flex items-center gap-2">
                    {getPageNumbers().map((page, idx) => (
                      <button
                        key={idx}
                        onClick={() =>
                          typeof page === "number" && goToPage(page)
                        }
                        disabled={page === "..."}
                        className={`min-w-[40px] h-10 rounded-xl font-black transition-all ${
                          page === currentPage
                            ? "bg-[var(--brand-frame,#06054e)] text-white"
                            : page === "..."
                              ? "bg-transparent text-slate-400 cursor-default"
                              : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                        }`}
                      >
                        {page}
                      </button>
                    ))}
                  </div>

                  <button
                    onClick={goToNextPage}
                    disabled={currentPage === totalPages}
                    className={`p-2 rounded-xl font-bold transition-all ${
                      currentPage === totalPages
                        ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    <ChevronRight size={20} />
                  </button>

                  <button
                    onClick={goToLastPage}
                    disabled={currentPage === totalPages}
                    className={`p-2 rounded-xl font-bold transition-all ${
                      currentPage === totalPages
                        ? "bg-slate-100 text-slate-400 cursor-not-allowed"
                        : "bg-slate-100 text-slate-700 hover:bg-slate-200"
                    }`}
                  >
                    <ChevronsRight size={20} />
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
