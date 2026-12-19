// app/admin/teams/components/RosterCard.tsx
// COMPLETE: Player menu + Coaching staff + onRefresh fix

"use client";

import { askConfirm } from "@/lib/ui/dialogs";
import { toast } from "sonner";
import { uniquePlayers } from "@/lib/rosters/uniquePlayers";
import { useState, type ReactNode } from "react";
import { useDraggable, useDroppable } from "@dnd-kit/core";
import { CSS } from "@dnd-kit/utilities";
import {
  SortableContext,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import SortablePlayer from "@/components/teams/SortablePlayer";
import PlayerMenuDropdown from "@/components/admin/teams/PlayerMenuDropdown";
import AddStaffModal from "@/components/admin/teams/modals/AddStaffModal";

import EditPlayerModal from "@/components/admin/teams/modals/EditPlayerModal";
import PlayerHistoryModal from "@/components/admin/teams/modals/PlayerHistoryModal";
import type {
  TeamRoster,
  Player,
  PlayerLeadership,
  Staff,
  UnavailableType,
} from "@/types/admin/teams.types";

// ── Unavailability helpers ────────────────────────────────────────────────────

const UNAVAIL_ICONS: Record<UnavailableType, string> = {
  injury:   "🤕",
  personal: "🏠",
  holiday:  "✈️",
  work:     "💼",
  other:    "📋",
};

const UNAVAIL_LABELS: Record<UnavailableType, string> = {
  injury:   "Injury",
  personal: "Personal",
  holiday:  "Holiday",
  work:     "Work",
  other:    "Other",
};

/** Weeks remaining until return date (negative = overdue) */
function weeksRemaining(unavailableUntil?: string): number | null {
  if (!unavailableUntil) return null;
  const diffMs = new Date(unavailableUntil).getTime() - Date.now();
  return Math.ceil(diffMs / (7 * 24 * 60 * 60 * 1000));
}

/**
 * Pool rows (shadow / unavailable) must use @dnd-kit `useDraggable`, not HTML5
 * `draggable`, so they share the same DndContext as team SortablePlayers.
 */
function DraggablePoolPlayerRow({
  dragId,
  rosterId,
  location,
  player,
  className,
  children,
}: {
  dragId: string;
  rosterId: string;
  location: "emergency" | "unavailable";
  player: Player;
  className: string;
  children: (dragHandle: ReactNode) => ReactNode;
}) {
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({
      id: dragId,
      data: {
        player,
        rosterId,
        location,
        teamIndex: undefined,
        teamName: undefined,
      },
    });

  const style = {
    transform: CSS.Translate.toString(transform),
    opacity: isDragging ? 0.45 : 1,
  };

  const handle = (
    <span
      {...attributes}
      {...listeners}
      className="flex-shrink-0 cursor-grab active:cursor-grabbing touch-none text-slate-400 hover:text-slate-600"
      aria-label="Drag to move player"
    >
      <svg className="w-6 h-6" fill="none" viewBox="0 0 24 24" stroke="currentColor">
        <path
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth={2}
          d="M4 8h16M4 16h16"
        />
      </svg>
    </span>
  );

  return (
    <div ref={setNodeRef} style={style} className={className}>
      {children(handle)}
    </div>
  );
}

// ── Shadow zone ───────────────────────────────────────────────────────────────

function ShadowZone({ rosterId, players, onReturn }: {
  rosterId: string;
  players: Player[];
  onReturn: (player: Player) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `shadow-${rosterId}`,
    data: { rosterId, location: "emergency" },
  });

  return (
    <div
      ref={setNodeRef}
      className={`rounded-2xl border-2 border-dashed p-4 transition-all ${
        isOver ? "border-amber-500 bg-amber-50" : "border-amber-200 bg-amber-50/50"
      }`}
    >
      <div className="flex items-center gap-2 mb-3">
        <span className="text-base">🔄</span>
        <h5 className="text-xs font-black uppercase text-amber-800 tracking-wider">
          Shadow / Train-On ({players.length})
        </h5>
        {isOver && (
          <span className="ml-auto text-[10px] font-black text-amber-600 animate-pulse">DROP HERE</span>
        )}
      </div>

      {players.length === 0 ? (
        <p className="text-xs text-amber-600/60 text-center py-3">
          Drag players here to add as shadow / train-on
        </p>
      ) : (
        <div className="space-y-1.5">
          {players.map((player) => {
            const name = player.firstName && player.lastName
              ? `${player.firstName} ${player.lastName}`
              : player.name || "Player";
            return (
              <DraggablePoolPlayerRow
                key={player.id}
                dragId={`pool-emergency-${rosterId}-${player.id}`}
                rosterId={rosterId}
                location="emergency"
                player={player}
                className="flex items-center justify-between px-3 py-2 bg-white border border-amber-200 rounded-xl group hover:border-amber-400 transition-all"
              >
                {(dragHandle) => (
                  <>
                    <div className="flex items-center gap-2 min-w-0">
                      {dragHandle}
                      <div>
                        <p className="text-sm font-bold text-slate-800">{name}</p>
                        {player.position && (
                          <p className="text-[10px] text-slate-400">{player.position}</p>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onReturn(player)}
                      className="text-[10px] font-black text-amber-700 uppercase opacity-0 group-hover:opacity-100 transition-opacity hover:text-amber-900 px-2 py-1 rounded-lg hover:bg-amber-100 flex-shrink-0"
                      title="Move back to pool"
                    >
                      Return
                    </button>
                  </>
                )}
              </DraggablePoolPlayerRow>
            );
          })}
        </div>
      )}
    </div>
  );
}

// ── Unavailable zone ──────────────────────────────────────────────────────────

function UnavailableZone({ rosterId, players, onReturn }: {
  rosterId: string;
  players: Player[];
  onReturn: (player: Player) => void;
}) {
  const { setNodeRef, isOver } = useDroppable({
    id: `unavailable-${rosterId}`,
    data: { rosterId, location: "unavailable" },
  });

  return (
    <div
      ref={setNodeRef}
      className={`rounded-2xl border-2 border-dashed p-4 transition-all ${
        isOver ? "border-red-400 bg-red-50" : "border-red-200 bg-red-50/40"
      }`}
    >
      <div className="flex items-center gap-2 mb-3">
        <span className="text-base">🚫</span>
        <h5 className="text-xs font-black uppercase text-red-800 tracking-wider">
          Unavailable ({players.length})
        </h5>
        {isOver && (
          <span className="ml-auto text-[10px] font-black text-red-500 animate-pulse">DROP HERE</span>
        )}
      </div>

      {players.length === 0 ? (
        <p className="text-xs text-red-400/60 text-center py-3">
          Drag players here to mark as unavailable
        </p>
      ) : (
        <div className="space-y-1.5">
          {players.map((player) => {
            const name = player.firstName && player.lastName
              ? `${player.firstName} ${player.lastName}`
              : player.name || "Player";
            const weeks = weeksRemaining(player.unavailableUntil);
            const typeIcon = player.unavailableType ? UNAVAIL_ICONS[player.unavailableType] : "📋";
            const typeLabel = player.unavailableType ? UNAVAIL_LABELS[player.unavailableType] : "Unavailable";

            return (
              <DraggablePoolPlayerRow
                key={player.id}
                dragId={`pool-unavailable-${rosterId}-${player.id}`}
                rosterId={rosterId}
                location="unavailable"
                player={player}
                className="flex items-start justify-between px-3 py-2.5 bg-white border border-red-200 rounded-xl group hover:border-red-300 transition-all"
              >
                {(dragHandle) => (
                  <>
                    <div className="flex items-start gap-2.5 min-w-0">
                      {dragHandle}
                      <span className="text-base mt-0.5 flex-shrink-0">{typeIcon}</span>
                      <div>
                        <p className="text-sm font-bold text-slate-800">{name}</p>
                        <p className="text-[10px] text-slate-500 font-semibold">{typeLabel}</p>
                        {player.unavailableNote && (
                          <p className="text-[10px] text-slate-400 italic">{player.unavailableNote}</p>
                        )}
                        {player.unavailableUntil && (
                          <div className="flex items-center gap-1.5 mt-1 flex-wrap">
                            {weeks !== null && weeks > 0 ? (
                              <span className="inline-flex items-center px-1.5 py-0.5 bg-orange-100 text-orange-700 rounded-full text-[10px] font-black">
                                {weeks} wk{weeks !== 1 ? "s" : ""} remaining
                              </span>
                            ) : weeks !== null && weeks <= 0 ? (
                              <span className="inline-flex items-center px-1.5 py-0.5 bg-green-100 text-green-700 rounded-full text-[10px] font-black">
                                Return due
                              </span>
                            ) : null}
                            <span className="text-[10px] text-slate-400">
                              Back {new Date(player.unavailableUntil).toLocaleDateString("en-AU", { day: "numeric", month: "short" })}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => onReturn(player)}
                      className="text-[10px] font-black text-slate-400 uppercase opacity-0 group-hover:opacity-100 transition-opacity hover:text-[var(--brand-ink,#06054e)] px-2 py-1 rounded-lg hover:bg-slate-100 flex-shrink-0 mt-0.5"
                      title="Return to squad"
                    >
                      Return
                    </button>
                  </>
                )}
              </DraggablePoolPlayerRow>
            );
          })}
        </div>
      )}
    </div>
  );
}

interface RosterCardProps {
  roster: TeamRoster;
  onAddTeam: () => void;
  onAddPlayer: (rosterId: string, teamIndex: number) => void;
  onRefresh?: () => void;
  /** Hide add / edit / remove controls (matrix code R). */
  readOnly?: boolean;
}

export default function RosterCard({
  roster,
  onAddTeam,
  onAddPlayer,
  onRefresh,
  readOnly = false,
}: RosterCardProps) {
  const [editingPlayer, setEditingPlayer] = useState<{
    player: Player;
    teamIndex: number;
  } | null>(null);

  const [viewingHistory, setViewingHistory] = useState<Player | null>(null);

  const [showAddStaff, setShowAddStaff] = useState(false);
  const [activeTeamIndex, setActiveTeamIndex] = useState<number | null>(null);
  const [editingStaff, setEditingStaff] = useState<any>(null);

  const totalPlayers = roster.teams.reduce(
    (sum, team) => sum + uniquePlayers(team.players).length,
    0,
  );
  const primaryColor = roster.clubColors?.primary || "#06054e";
  const secondaryColor = roster.clubColors?.secondary || "#3b82f6";

  // Helper to refresh data
  const refreshData = () => {
    if (onRefresh) {
      onRefresh();
    } else {
      window.location.reload();
    }
  };

  // Update player leadership
  const handleUpdateLeadership = async (
    player: Player,
    teamIndex: number,
    leadership: PlayerLeadership,
  ) => {
    try {
      const response = await fetch(
        `/api/admin/teams/rosters/${roster.id}/teams/${teamIndex}/players/${player.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ leadership }),
        },
      );

      if (response.ok) {
        refreshData();
      }
    } catch (error) {
      console.error("Error updating leadership:", error);
      toast.error("Failed to update leadership");
    }
  };

  // Edit player number/position
  const handleEditPlayer = async (
    player: Player,
    teamIndex: number,
    number: string,
    position: string,
  ) => {
    try {
      const response = await fetch(
        `/api/admin/teams/rosters/${roster.id}/teams/${teamIndex}/players/${player.id}`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ number, position }),
        },
      );

      if (response.ok) {
        setEditingPlayer(null);
        refreshData();
      } else {
        toast.error("Failed to update player");
      }
    } catch (error) {
      console.error("Error updating player:", error);
      toast.error("Failed to update player");
    }
  };

  // Remove player from team
  const handleRemovePlayer = async (player: Player, teamIndex: number) => {
    if (!(await askConfirm(`Remove ${player.firstName} ${player.lastName} from team?`))) {
      return;
    }

    try {
      const response = await fetch(
        `/api/admin/teams/rosters/${roster.id}/teams/${teamIndex}/players/${player.id}`,
        {
          method: "DELETE",
        },
      );

      if (response.ok) {
        refreshData();
      }
    } catch (error) {
      console.error("Error removing player:", error);
      toast.error("Failed to remove player");
    }
  };

  // Add/update staff
  const handleSaveStaff = async (staffData: any) => {
    if (activeTeamIndex === null) return;

    try {
      const url = editingStaff
        ? `/api/admin/teams/rosters/${roster.id}/teams/${activeTeamIndex}/staff/${editingStaff.id}`
        : `/api/admin/teams/rosters/${roster.id}/teams/${activeTeamIndex}/staff`;

      const method = editingStaff ? "PATCH" : "POST";

      const response = await fetch(url, {
        method,
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(staffData),
      });

      if (response.ok) {
        setShowAddStaff(false);
        setEditingStaff(null);
        setActiveTeamIndex(null);
        refreshData();
      } else {
        const error = await response.json();
        console.error("Save failed:", error);
        toast.error(`Failed to save staff: ${error.details || error.error}`);
      }
    } catch (error) {
      console.error("Error saving staff:", error);
      toast.error("Failed to save staff member");
    }
  };

  // Delete staff
  const handleDeleteStaff = async (staffId: string, teamIndex: number) => {
    if (!(await askConfirm("Remove this staff member?"))) return;

    try {
      const response = await fetch(
        `/api/admin/teams/rosters/${roster.id}/teams/${teamIndex}/staff/${staffId}`,
        {
          method: "DELETE",
        },
      );

      if (response.ok) {
        refreshData();
      }
    } catch (error) {
      console.error("Error deleting staff:", error);
      toast.error("Failed to delete staff member");
    }
  };

  return (
    <div className="bg-white rounded-3xl shadow-xl overflow-hidden">
      {/* Header */}
      <div
        className="relative px-8 py-6"
        style={{
          background: `linear-gradient(135deg, ${primaryColor} 0%, ${secondaryColor} 100%)`,
        }}
      >
        {roster.clubLogo && (
          <div
            className="absolute right-6 top-1/2 -translate-y-1/2 opacity-20"
            style={{ width: "120px", height: "120px" }}
          >
            <img
              src={roster.clubLogo}
              alt=""
              className="w-full h-full object-contain"
            />
          </div>
        )}

        <div className="relative z-10">
          <h3 className="text-3xl font-black uppercase text-white tracking-tight mb-2">
            {roster.clubName || "Club Name"}
          </h3>
          <div className="flex items-center gap-3 text-white/90 text-sm font-bold">
            <span className="px-3 py-1 bg-white/20 rounded-lg">
              {roster.category}
            </span>
            <span className="px-3 py-1 bg-white/20 rounded-lg">
              {roster.division}
            </span>
            <span className="px-3 py-1 bg-white/20 rounded-lg">
              {roster.gender}
            </span>
          </div>
        </div>

        <div className="absolute right-8 top-1/2 -translate-y-1/2 flex gap-6 items-center text-white">
          <div className="text-center">
            <div className="text-4xl font-black">{roster.teams.length}</div>
            <div className="text-xs font-bold uppercase opacity-75">Teams</div>
          </div>
          <div className="text-center">
            <div className="text-4xl font-black">{totalPlayers}</div>
            <div className="text-xs font-bold uppercase opacity-75">
              Players
            </div>
          </div>

          <button
            style={readOnly ? { display: "none" } : undefined}
            onClick={(e) => {
              e.stopPropagation();
              onAddTeam();
            }}
            className="ml-4 px-4 py-2 bg-white/20 hover:bg-white/30 backdrop-blur-sm text-white rounded-lg font-black uppercase text-sm transition-all flex items-center gap-2 border-2 border-white/30"
          >
            <svg
              className="w-5 h-5"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 4v16m8-8H4"
              />
            </svg>
            Add Team
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="p-8">
        {roster.teams.length > 0 ? (
          <div className="space-y-6">
            {roster.teams.map((team, teamIndex) => (
              <TeamSection
                key={teamIndex}
                team={team}
                teamIndex={teamIndex}
                rosterId={roster.id!}
                clubId={roster.clubId}
                readOnly={readOnly}
                onAddPlayer={onAddPlayer}
                onEditPlayer={(player: Player) => {
                  setEditingPlayer({ player, teamIndex });
                }}
                onUpdateLeadership={(player: Player, leadership: PlayerLeadership) =>
                  handleUpdateLeadership(player, teamIndex, leadership)
                }
                onViewHistory={(player: Player) => {
                  setViewingHistory(player);
                }}
                onRemovePlayer={(player: Player) =>
                  handleRemovePlayer(player, teamIndex)
                }
                onAddStaff={() => {
                  setActiveTeamIndex(teamIndex);
                  setShowAddStaff(true);
                }}
                onEditStaff={(staff: Staff) => {
                  setActiveTeamIndex(teamIndex);
                  setEditingStaff(staff);
                  setShowAddStaff(true);
                }}
                onDeleteStaff={(staffId: string) =>
                  handleDeleteStaff(staffId, teamIndex)
                }
              />
            ))}
          </div>
        ) : (
          <div className="text-center py-16 bg-gradient-to-br from-slate-50 to-blue-50 rounded-2xl border-2 border-dashed border-blue-300">
            <div className="mb-4">
              <svg
                className="w-20 h-20 mx-auto text-blue-400"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
                />
              </svg>
            </div>
            <p className="text-xl font-black text-slate-700 mb-2">
              No Teams Created Yet
            </p>
            <p className="text-slate-500 mb-6">
              Create your first team to start adding players
            </p>
            <button
              style={readOnly ? { display: "none" } : undefined}
              onClick={onAddTeam}
              className="px-8 py-4 bg-[var(--brand-frame,#06054e)] text-white rounded-xl font-black uppercase text-sm hover:bg-blue-900 transition-all shadow-lg inline-flex items-center gap-2"
            >
              <svg
                className="w-5 h-5"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M12 4v16m8-8H4"
                />
              </svg>
              Add Your First Team
            </button>
          </div>
        )}

        {roster.teams.length > 0 && (
          <div className="mt-6 pt-6 border-t border-slate-200 space-y-4">
            {/* Shadow / Train-on zone */}
            <ShadowZone
              rosterId={roster.id!}
              players={roster.shadowPlayers ?? []}
              onReturn={(player) => {
                // Move back to pool: just remove from shadow, page handleDragEnd won't fire
                // Use a direct roster update via refresh (parent handles via drag)
                refreshData();
              }}
            />

            {/* Unavailable zone */}
            <UnavailableZone
              rosterId={roster.id!}
              players={roster.withdrawn ?? []}
              onReturn={(player) => {
                refreshData();
              }}
            />

            <button
              style={readOnly ? { display: "none" } : undefined}
              onClick={onAddTeam}
              className="w-full px-6 py-3 bg-slate-100 hover:bg-slate-200 text-slate-700 rounded-xl font-black uppercase text-sm transition-all border-2 border-dashed border-slate-300"
            >
              + Add Another Team
            </button>
          </div>
        )}
      </div>

      {/* Add Staff Modal */}
      {showAddStaff && activeTeamIndex !== null && (
        <AddStaffModal
          teamName={roster.teams[activeTeamIndex].name}
          id={roster.clubId}
          editingStaff={editingStaff}
          onClose={() => {
            setShowAddStaff(false);
            setEditingStaff(null);
            setActiveTeamIndex(null);
          }}
          onSubmit={handleSaveStaff}
        />
      )}

      {/* Edit Player Modal */}
      {editingPlayer && (
        <EditPlayerModal
          player={editingPlayer.player}
          teamName={roster.teams[editingPlayer.teamIndex].name}
          onClose={() => setEditingPlayer(null)}
          onSave={(number, position) =>
            handleEditPlayer(
              editingPlayer.player,
              editingPlayer.teamIndex,
              number,
              position,
            )
          }
        />
      )}

      {/* Player History Modal */}
      {viewingHistory && (
        <PlayerHistoryModal
          player={viewingHistory}
          onClose={() => setViewingHistory(null)}
        />
      )}
    </div>
  );
}

// Team Section with Players + Staff
function TeamSection({
  team,
  teamIndex,
  rosterId,
  clubId,
  onAddPlayer,
  onEditPlayer,
  onUpdateLeadership,
  onViewHistory,
  onRemovePlayer,
  onAddStaff,
  onEditStaff,
  onDeleteStaff,
  readOnly,
}: any) {
  const players: Player[] = uniquePlayers(team.players);
  const { setNodeRef } = useDroppable({
    id: `team-${rosterId}-${teamIndex}`,
    data: { rosterId, location: "team", teamIndex, teamName: team.name },
  });

  return (
    <div className="border-2 border-slate-200 rounded-2xl overflow-hidden">
      {/* Team Header */}
      <div className="bg-gradient-to-r from-slate-800 to-slate-700 px-6 py-4 flex items-center justify-between">
        <div>
          <h4 className="text-xl font-black text-white uppercase">
            {team.name}
          </h4>
          <div className="text-sm text-slate-300 font-bold mt-1">
            {players.length} player{players.length !== 1 ? "s" : ""}
          </div>
        </div>

        <button
          style={readOnly ? { display: "none" } : undefined}
          onClick={() => onAddPlayer(rosterId, teamIndex)}
          className="px-4 py-2 bg-white/20 hover:bg-white/30 text-white rounded-lg font-black uppercase text-sm transition-all flex items-center gap-2"
        >
          <svg
            className="w-5 h-5"
            fill="none"
            viewBox="0 0 24 24"
            stroke="currentColor"
          >
            <path
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeWidth={2}
              d="M12 4v16m8-8H4"
            />
          </svg>
          Add Player
        </button>
      </div>

      {/* Players List */}
      <div ref={setNodeRef} className="min-h-[100px] p-4 bg-white">
        {players.length === 0 ? (
          <div className="text-center py-8 text-slate-400">
            <p className="font-bold mb-2">No players yet</p>
            <p className="text-sm">Click "Add Player" to get started</p>
          </div>
        ) : (
          <SortableContext
            items={players.map((p: Player) => p.id)}
            strategy={verticalListSortingStrategy}
          >
            <div className="space-y-2">
              {players.map((player: Player) => (
                <div key={player.id} className="relative group">
                  <SortablePlayer
                    player={player}
                    rosterId={rosterId}
                    location="team"
                    teamIndex={teamIndex}
                    teamName={team.name}
                    variant="normal"
                  />

                  {/* Player Menu */}
                  <div className="absolute right-2 top-1/2 -translate-y-1/2" style={readOnly ? { display: "none" } : undefined}>
                    <PlayerMenuDropdown
                      player={player}
                      onEdit={() => onEditPlayer(player)}
                      onUpdateLeadership={(leadership) =>
                        onUpdateLeadership(player, leadership)
                      }
                      onViewHistory={() => onViewHistory(player)}
                      onRemove={() => onRemovePlayer(player)}
                    />
                  </div>
                </div>
              ))}
            </div>
          </SortableContext>
        )}
      </div>

      {/* COACHING STAFF SECTION */}
      <div className="border-t-2 border-slate-200 bg-slate-50">
        <div className="px-6 py-4 flex items-center justify-between bg-gradient-to-r from-blue-50 to-purple-50">
          <h5 className="text-lg font-black text-slate-800 uppercase flex items-center gap-2">
            <svg
              className="w-5 h-5 text-blue-600"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M21 13.255A23.931 23.931 0 0112 15c-3.183 0-6.22-.62-9-1.745M16 6V4a2 2 0 00-2-2h-4a2 2 0 00-2 2v2m4 6h.01M5 20h14a2 2 0 002-2V8a2 2 0 00-2-2H5a2 2 0 00-2 2v10a2 2 0 002 2z"
              />
            </svg>
            Coaching Staff
          </h5>

          <button
            style={readOnly ? { display: "none" } : undefined}
            onClick={onAddStaff}
            className="px-4 py-2 bg-blue-600 hover:bg-blue-700 text-white rounded-lg font-black uppercase text-sm transition-all flex items-center gap-2"
          >
            <svg
              className="w-4 h-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M12 4v16m8-8H4"
              />
            </svg>
            Add Staff
          </button>
        </div>

        <div className="p-4">
          {!team.staff || team.staff.length === 0 ? (
            <div className="text-center py-6 text-slate-400">
              <svg
                className="w-12 h-12 mx-auto mb-2 opacity-50"
                fill="none"
                viewBox="0 0 24 24"
                stroke="currentColor"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={2}
                  d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
                />
              </svg>
              <p className="text-sm font-bold">No coaching staff assigned</p>
              <p className="text-xs mt-1">
                Click "Add Staff" to add coaches and support staff
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {team.staff.map((staff: any) => (
                <StaffCard
                  key={staff.id}
                  staff={staff}
                  readOnly={readOnly}
                  onEdit={() => onEditStaff(staff)}
                  onDelete={() => onDeleteStaff(staff.id)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

// Staff Card Component
function StaffCard({ staff, onEdit, onDelete, readOnly }: any) {
  const roleIcons: Record<string, string> = {
    head_coach: "🏆",
    assistant_coach: "📋",
    manager: "📊",
    physio: "⚕️",
    trainer: "💪",
    doctor: "🩺",
    analyst: "📈",
    equipment: "🎽",
  };

  const roleLabels: Record<string, string> = {
    head_coach: "Head Coach",
    assistant_coach: "Assistant Coach",
    manager: "Team Manager",
    physio: "Physiotherapist",
    trainer: "Trainer",
    doctor: "Team Doctor",
    analyst: "Analyst",
    equipment: "Equipment Manager",
  };

  return (
    <div className="p-4 bg-white border-2 border-slate-200 rounded-xl hover:border-slate-300 transition-all group">
      <div className="flex items-start gap-4">
        <div className="text-3xl flex-shrink-0">{roleIcons[staff.role]}</div>

        <div className="flex-1 min-w-0">
          <div className="font-black text-lg text-slate-800">
            {staff.memberName}
          </div>
          <div className="text-sm text-blue-600 font-bold">
            {roleLabels[staff.role]}
          </div>

          {staff.qualifications && staff.qualifications.length > 0 && (
            <div className="mt-2 space-y-1">
              {staff.qualifications.map((qual: any) => (
                <div key={qual.id} className="text-sm">
                  <span className="px-2 py-1 bg-green-100 text-green-700 rounded text-xs font-bold">
                    {qual.name}
                  </span>
                  {qual.expiryDate && (
                    <span className="ml-2 text-xs text-slate-500">
                      Expires: {new Date(qual.expiryDate).toLocaleDateString()}
                    </span>
                  )}
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Actions */}
        <div className="flex gap-2 opacity-0 group-hover:opacity-100 transition-opacity" style={readOnly ? { display: "none" } : undefined}>
          <button
            onClick={onEdit}
            className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-blue-100 text-blue-600"
            title="Edit staff member"
          >
            <svg
              className="w-4 h-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"
              />
            </svg>
          </button>

          <button
            onClick={onDelete}
            className="w-8 h-8 flex items-center justify-center rounded-lg hover:bg-red-100 text-red-600"
            title="Remove staff member"
          >
            <svg
              className="w-4 h-4"
              fill="none"
              viewBox="0 0 24 24"
              stroke="currentColor"
            >
              <path
                strokeLinecap="round"
                strokeLinejoin="round"
                strokeWidth={2}
                d="M19 7l-.867 12.142A2 2 0 0116.138 21H7.862a2 2 0 01-1.995-1.858L5 7m5 4v6m4-6v6m1-10V4a1 1 0 00-1-1h-4a1 1 0 00-1 1v3M4 7h16"
              />
            </svg>
          </button>
        </div>
      </div>
    </div>
  );
}
