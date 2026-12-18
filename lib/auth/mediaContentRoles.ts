// lib/auth/mediaContentRoles.ts
// Roles allowed to manage news + events (calendar) in admin — aligned with
// adminRouteAccess `/admin/news` and ROLE_MATRIX (media / committee / org admins).

export const MEDIA_CONTENT_ADMIN_ROLES: string[] = [
  "super-admin",
  "association-admin",
  "assoc-committee",
  "media-marketing",
  "club-admin",
  "club-committee",
];

/**
 * Who may change the public home page gallery. Clubs run their news and events, but the gallery pictures are
 * looked after by the association and its media officers, so club administrators and committees are not included.
 */
export const HOME_GALLERY_ROLES: string[] = MEDIA_CONTENT_ADMIN_ROLES.filter((r) => r !== "club-admin" && r !== "club-committee");
