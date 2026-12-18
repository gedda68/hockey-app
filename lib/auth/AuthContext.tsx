// lib/auth/AuthContext.tsx
"use client";

import { skipsIdleSignOut } from "@/lib/auth/sessionLifetime";
import { getRoleDashboard } from "@/lib/auth/roleRedirects";
import {
  createContext,
  useContext,
  useState,
  useEffect,
  useRef,
  useCallback,
  ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import type { ScopedRole } from "@/lib/auth/session";
import type { AccessPayload } from "@/lib/access/memberAccess";
import type { PersonaOption } from "@/lib/auth/sessionPersona";
import { syncBrowserToPortalSubdomain } from "@/lib/tenant/clientTenantHost";
import { encodeActivity, homePathFromLocation, idleExpired, idleMs, LAST_ACTIVITY_KEY, lastActivityFor } from "@/lib/auth/idle";


export interface User {
  /** When this sign-in was issued (seconds since 1970); ties idle tracking to one sign-in. */
  sessionIssuedAt?: number;
  /** Signed in with "keep me signed in on this device". */
  remembered?: boolean;
  userId?: string;
  memberId?: string;
  username: string;
  email: string;
  firstName: string;
  lastName: string;
  role: string;
  /** All role assignments from the session (for menu / feature checks). */
  scopedRoles?: ScopedRole[];
  /** Switchable personas when the user has more than one role scope. */
  personas?: PersonaOption[];
  /** The organisation the person last worked in (restored after login). */
  lastPersonaKey?: string;
  /** Roles & Access Matrix result for the organisation the user is working in (null until loaded). */
  access?: AccessPayload | null;
  /** Matches JWT active scope (from session cookie). */
  activePersonaKey?: string;
  /** Whether this person is a recorded parent/guardian (decides if the family pages are offered). */
  family?: { hasChildren: boolean };
  /** Whether this person is an official / is paid (decides if My Duties and My Pay are offered). */
  officiating?: { isOfficial: boolean; paid: boolean };
  /** What a plain member has to look at (decides if appointments, meetings, injuries and incidents are offered). */
  menuFacts?: { appointments: boolean; meetings: boolean; injuries: boolean; incidents: boolean };
  /** How many clubs and associations report to the association being worked in. */
  orgBelow?: { clubs: number; associations: number };
  associationId?: string | null;
  /**
   * Hierarchical tier of the user's primary association.
   * Populated at login from the association's numeric level field.
   *   "national"  = level 0  (e.g. Hockey Australia)
   *   "state"     = level 1  (e.g. Hockey QLD)
   *   "city"      = level 2  (e.g. Brisbane Hockey)
   *   "district"  = level 3+ (sub-regional bodies)
   * Absent for club-scoped users and super-admin.
   */
  associationLevel?: "national" | "state" | "city" | "district" | null;
  clubId?: string | null;
  clubSlug?: string | null;
  clubName?: string | null;
  forcePasswordChange?: boolean;
  status?: string;
  /** Host slug for {slug}.{PORTAL_ROOT_DOMAIN} — aligns browser with middleware. */
  portalSubdomain?: string | null;
}

function mapMePayload(raw: Record<string, unknown>): User {
  return {
    userId: raw.userId as string | undefined,
    memberId: raw.memberId ? String(raw.memberId) : undefined,
    username: (raw.username as string) || "",
    remembered: raw.remembered === true,
    sessionIssuedAt: typeof raw.sessionIssuedAt === "number" ? raw.sessionIssuedAt : undefined,
    email: (raw.email as string) || "",
    firstName:
      (raw.firstName as string) ||
      String(raw.name || "").split(" ")[0] ||
      "",
    lastName:
      (raw.lastName as string) ||
      String(raw.name || "").split(" ").slice(1).join(" ") ||
      "",
    // "public" is the anonymous visitor role; a signed-in person with no better role is a member.
    role: !raw.role || raw.role === "public" ? "member" : (raw.role as string),
    scopedRoles: Array.isArray(raw.scopedRoles)
      ? (raw.scopedRoles as ScopedRole[])
      : [],
    lastPersonaKey: typeof raw.lastPersonaKey === "string" ? raw.lastPersonaKey : undefined,
    personas: Array.isArray(raw.personas)
      ? (raw.personas as PersonaOption[])
      : undefined,
    activePersonaKey: (raw.activePersonaKey as string) || undefined,
    family: raw.family && typeof (raw.family as { hasChildren?: unknown }).hasChildren === "boolean" ? { hasChildren: (raw.family as { hasChildren: boolean }).hasChildren } : undefined,
    officiating: raw.officiating && typeof (raw.officiating as { isOfficial?: unknown }).isOfficial === "boolean" ? { isOfficial: (raw.officiating as { isOfficial: boolean }).isOfficial, paid: (raw.officiating as { paid?: unknown }).paid === true } : undefined,
    menuFacts: raw.menuFacts && typeof (raw.menuFacts as { meetings?: unknown }).meetings === "boolean" ? (raw.menuFacts as NonNullable<User["menuFacts"]>) : undefined,
    access: (raw.access as AccessPayload | null) ?? null,
    orgBelow: raw.orgBelow && typeof (raw.orgBelow as { clubs?: unknown }).clubs === "number" ? (raw.orgBelow as { clubs: number; associations: number }) : undefined,
    associationId: (raw.associationId as string) ?? null,
    associationLevel:
      (raw.associationLevel as User["associationLevel"]) ?? null,
    clubId: (raw.clubId as string) ?? null,
    clubSlug: (raw.clubSlug as string) ?? null,
    clubName: (raw.clubName as string) ?? null,
    forcePasswordChange: raw.forcePasswordChange === true,
    portalSubdomain: (raw.portalSubdomain as string) ?? null,
  };
}

interface AuthContextType {
  user: User | null;
  isAuthenticated: boolean;
  isLoading: boolean;
  setUser: (user: User | null) => void;
  refreshUser: () => Promise<void>;
  /** Resolves true when the browser is being moved to another organisation's address (nothing more should run here). */
  switchPersona: (personaKey: string) => Promise<boolean>;
  /** Signs out and returns to the top-level site (to "home") or its sign-in page (to "login"). */
  logout: (to?: "home" | "login", reason?: string) => Promise<void>;
  hasPermission: (permission: string) => boolean;
  canAccessResource: (type: "association" | "club", id: string) => boolean;
}

const AuthContext = createContext<AuthContextType | undefined>(undefined);

// Simple permission check based on role — mirrors middleware logic
function roleHasPermission(role: string, permission: string): boolean {
  const ADMIN_ROLES = [
    "super-admin",
    "association-admin",
    "assoc-committee",
    "assoc-coach",
    "assoc-selector",
    "assoc-registrar",
    "media-marketing",
    "club-admin",
    "club-committee",
    "registrar",
    "coach",
    "manager",
    "umpire",
    "technical-official",
    "volunteer",
    "team-selector",
  ];

  const permissions: Record<string, string[]> = {
    "manage:all":          ["super-admin"],
    "manage:association":  ["super-admin", "association-admin"],
    "manage:club":         ["super-admin", "association-admin", "club-admin"],
    "manage:members":      ["super-admin", "association-admin", "club-admin", "club-committee", "registrar"],
    "manage:players":      ["super-admin", "association-admin", "club-admin", "club-committee", "registrar", "coach", "manager"],
    "manage:teams":        ["super-admin", "association-admin", "club-admin", "coach", "manager"],
    "manage:nominations":  ["super-admin", "association-admin", "assoc-selector", "assoc-coach", "club-admin", "team-selector", "coach"],
    "manage:media":        ["super-admin", "association-admin", "assoc-committee", "media-marketing", "club-admin"],
    "manage:finance":      ["super-admin", "association-admin", "assoc-committee", "assoc-registrar", "club-admin", "club-committee", "registrar"],
    "view:admin":          ADMIN_ROLES,
    "view:portal":         [...ADMIN_ROLES, "player", "member", "parent"],
  };

  return permissions[permission]?.includes(role) ?? false;
}

function effectiveRoles(user: User): string[] {
  const roles = new Set<string>([user.role]);
  for (const r of user.scopedRoles ?? []) {
    if (r?.role) roles.add(r.role);
  }
  return Array.from(roles);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUserState] = useState<User | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const router = useRouter();
  const idleTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Idle time-out in minutes: set by an administrator (1-60, default 5).
  const [idleMinutes, setIdleMinutes] = useState(30);

  const refreshUser = useCallback(async () => {
    try {
      const res = await fetch("/api/auth/me", { credentials: "include" });
      if (res.ok) {
        const data = await res.json();
        if (data.user) {
          const u = mapMePayload(data.user as Record<string, unknown>);
          setUserState(u);
          try {
            localStorage.setItem("user", JSON.stringify(u));
          } catch {
            /* ignore quota */
          }
          return;
        }
      }
      localStorage.removeItem("user");
      setUserState(null);
    } catch {
      try {
        const stored = localStorage.getItem("user");
        if (stored) setUserState(JSON.parse(stored));
      } catch {
        /* ignore */
      }
    }
  }, []);

  // Load user — verify against server session (authoritative), fall back to localStorage
  useEffect(() => {
    const loadUser = async () => {
      try {
        const res = await fetch("/api/auth/me", { credentials: "include" });
        if (res.ok) {
          const data = await res.json();
          if (data.user) {
            const u = mapMePayload(data.user as Record<string, unknown>);
            setUserState(u);
            try {
              localStorage.setItem("user", JSON.stringify(u));
            } catch {
              /* ignore */
            }
            return;
          }
        }
        localStorage.removeItem("user");
        setUserState(null);
      } catch {
        try {
          const stored = localStorage.getItem("user");
          if (stored) setUserState(JSON.parse(stored));
        } catch {
          /* ignore */
        }
      } finally {
        setIsLoading(false);
      }
    };

    void loadUser();
  }, []);

  // Pick up role changes made while this tab was open (e.g. an administrator ends your role): check again
  // whenever the tab comes back into view, at most every 30 seconds. If the role you were using has ended
  // the server moves the session, so land on the page that suits your new role.
  const userRef = useRef<User | null>(null);
  userRef.current = user;
  const lastRoleCheck = useRef(0);
  useEffect(() => {
    if (!user) return;
    const check = async () => {
      if (document.visibilityState !== "visible") return;
      const now = Date.now();
      if (now - lastRoleCheck.current < 30_000) return;
      lastRoleCheck.current = now;
      try {
        const res = await fetch("/api/auth/me", { credentials: "include" });
        if (res.status === 401) return;
        if (!res.ok) return;
        const data = await res.json();
        if (!data.user) return;
        const next = mapMePayload(data.user as Record<string, unknown>);
        const prev = userRef.current;
        setUserState(next);
        try {
          localStorage.setItem("user", JSON.stringify(next));
        } catch {
          /* ignore */
        }
        const moved =
          !!prev &&
          (prev.role !== next.role || (prev.clubId ?? null) !== (next.clubId ?? null) || (prev.associationId ?? null) !== (next.associationId ?? null));
        if (moved) window.location.assign(getRoleDashboard(next.role, next.clubSlug || next.clubId, next.associationId));
      } catch {
        /* offline: try again next time */
      }
    };
    document.addEventListener("visibilitychange", check);
    window.addEventListener("focus", check);
    return () => {
      document.removeEventListener("visibilitychange", check);
      window.removeEventListener("focus", check);
    };
  }, [user?.userId]); // eslint-disable-line react-hooks/exhaustive-deps

  const switchPersona = useCallback(
    async (personaKey: string) => {
      const res = await fetch("/api/auth/switch-persona", {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ personaKey }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        throw new Error((err as { error?: string }).error || "Switch failed");
      }
      const data = (await res.json().catch(() => ({}))) as {
        portalSubdomain?: string | null;
        sessionJwt?: string;
      };
      // A profile on another tenant host: carry the session there and land on its dashboard.
      if (syncBrowserToPortalSubdomain(data.portalSubdomain, data.sessionJwt)) return true;
      await refreshUser();
      return false;
    },
    [refreshUser],
  );

  const setUser = useCallback((u: User | null) => {
    setUserState(u);
    if (u) {
      localStorage.setItem("user", JSON.stringify(u));
    } else {
      localStorage.removeItem("user");
    }
  }, []);

  /** Sign out on the server (which says where to go next), clear local state, then do a full navigation. */
  const signOut = useCallback(async (to: "home" | "login", reason?: string) => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    let redirectTo = to === "login" ? "/login" : "/";
    try {
      const res = await fetch("/api/auth/logout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ to, reason, returnPath: reason === "idle" ? homePathFromLocation(window.location.pathname) : undefined }),
      });
      const data = await res.json().catch(() => ({}));
      if (typeof data.redirectTo === "string" && data.redirectTo) redirectTo = data.redirectTo;
    } catch {
      // ignore network errors: fall back to this host's page
    }
    setUserState(null);
    localStorage.removeItem("user");
    // Forget the last-activity time too, so a session that somehow survives the sign-out can't be signed out again at once.
    try { localStorage.removeItem(LAST_ACTIVITY_KEY); } catch { /* ignore */ }
    // Full page load on the top-level site: drops the signed-in client state and any club/association host.
    window.location.assign(redirectTo);
  }, []);

  const logout = useCallback((to: "home" | "login" = "login", reason?: string) => signOut(to, reason), [signOut]);

  // ── Idle sign-out ────────────────────────────────────────────────────────
  // After the configured idle time the person is signed out completely and returned to the club or
  // association home page they were in. The time of the last activity is kept so a closed tab or a sleeping
  // computer is caught too.
  useEffect(() => {
    let alive = true;
    fetch("/api/auth/idle-settings")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => { if (alive && d && Number.isFinite(d.idleMinutes)) setIdleMinutes(d.idleMinutes); })
      .catch(() => undefined);
    return () => { alive = false; };
  }, []);

  const markActive = useCallback(() => {
    try { localStorage.setItem(LAST_ACTIVITY_KEY, encodeActivity(user?.sessionIssuedAt, Date.now())); } catch { /* ignore */ }
  }, [user?.sessionIssuedAt]);

  const onSetupPage = () => typeof window !== "undefined" && /^\/(two-step|change-password)(\/|$)/.test(window.location.pathname);
  const resetIdleTimer = useCallback((): void => {
    if (idleTimer.current) clearTimeout(idleTimer.current);
    idleTimer.current = setTimeout(() => {
      // Setting up 2-step means switching to a phone for minutes: don't sign out part-way through.
      if (onSetupPage()) { resetIdleTimer(); return; }
      void signOut("home", "idle");
    }, idleMs(idleMinutes));
  }, [signOut, idleMinutes]);

  // Attach / detach activity listeners when user is logged in
  useEffect(() => {
    if (!user || skipsIdleSignOut(user.remembered, user.role)) {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      return;
    }

    const lastSeen = () => {
      try { return lastActivityFor(localStorage.getItem(LAST_ACTIVITY_KEY), user.sessionIssuedAt); } catch { return null; }
    };
    // Coming back to a page after the idle time has already passed: sign out straight away.
    if (!onSetupPage() && idleExpired(lastSeen(), Date.now(), idleMinutes)) {
      void signOut("home", "idle");
      return;
    }

    let lastWrite = 0;
    const EVENTS = ["mousedown", "mousemove", "keydown", "touchstart", "scroll", "click"];
    const handleActivity = () => {
      resetIdleTimer();
      const now = Date.now();
      if (now - lastWrite > 2000) { lastWrite = now; markActive(); }
    };
    const onVisible = () => {
      if (document.visibilityState !== "visible") return;
      if (!onSetupPage() && idleExpired(lastSeen(), Date.now(), idleMinutes)) void signOut("home", "idle");
    };

    markActive();
    resetIdleTimer(); // start timer on login
    EVENTS.forEach((ev) => window.addEventListener(ev, handleActivity, { passive: true }));
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      if (idleTimer.current) clearTimeout(idleTimer.current);
      EVENTS.forEach((ev) => window.removeEventListener(ev, handleActivity));
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [user, resetIdleTimer, markActive, signOut, idleMinutes]);

  const hasPermission = useCallback(
    (permission: string) => {
      if (!user) return false;
      if (user.role === "super-admin") return true;
      return effectiveRoles(user).some((r) => roleHasPermission(r, permission));
    },
    [user],
  );

  const canAccessResource = useCallback(
    (type: "association" | "club", id: string): boolean => {
      if (!user) return false;
      if (user.role === "super-admin") return true;
      if (type === "association") {
        if (user.role === "association-admin") return user.associationId === id;
        // assoc staff roles
        const assocStaff = ["assoc-committee","assoc-coach","assoc-selector","assoc-registrar"];
        if (assocStaff.includes(user.role)) return user.associationId === id;
        return false;
      }
      if (type === "club") {
        if (user.role === "association-admin") return true; // can see all clubs in their assoc
        const clubRoles = ["club-admin","club-committee","registrar","coach","manager","team-selector","player","member","parent","volunteer","umpire"];
        if (clubRoles.includes(user.role)) return user.clubId === id;
      }
      return false;
    },
    [user]
  );

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: !!user,
        isLoading,
        setUser,
        refreshUser,
        switchPersona,
        logout,
        hasPermission,
        canAccessResource,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) throw new Error("useAuth must be used within an AuthProvider");
  return context;
}
