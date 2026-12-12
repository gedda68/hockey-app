/**
 * POST /api/clubs/[clubId]/register
 *
 * Public endpoint — completes a new member's self-registration via a tokenised
 * invite link.  No session required; the invite token is the authentication
 * and authorisation mechanism.
 *
 * Request body: SelfRegistrationBody (see types/inviteTokens.ts)
 *
 * Processing steps:
 *   1. Re-validate the invite token (active, not expired, not exhausted)
 *   2. Validate required fields (name, DOB, email, emergency contact, role)
 *   3. Guard against duplicate email within the club
 *   4. Generate a memberId (same atomic sequence as admin route)
 *   5. Insert member document into `members`
 *   6. Insert role request into `role_requests` (status: pending_payment | awaiting_approval)
 *   7. Atomically increment token useCount
 *   8. Fire-and-forget confirmation email to the registrant
 *   9. Return RegistrationResult
 *
 * Returns 201 on success, 400/404/409/410/500 on failure.
 */

import { recordMemberChange } from "@/lib/members/changeHistory";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { NextRequest, NextResponse } from "next/server";
import { v4 as uuidv4 } from "uuid";
import type { Db } from "mongodb";
import clientPromise, { getDatabaseName } from "@/lib/mongodb";
import { ROLE_DEFINITIONS, getRoleLabel } from "@/lib/types/roles";
import { activeLists } from "@/lib/registration/clubLists";
import { loadLevels, payable, primaryUserRole, quoteFor, roleKind } from "@/lib/registration/fees";
import { rateLimitResponse } from "@/lib/rateLimit";
import { loadOpenRegistration } from "@/lib/registration/openRegistration";
import { sendEmail } from "@/lib/email/client";
import { buildRegistrationConfirmationEmail } from "@/lib/email/templates/registrationConfirmation";
import type { SelfRegistrationBody, RegistrationResult } from "@/types/inviteTokens";

// ── Shared memberId generator (mirrors app/api/admin/members/route.ts) ────────

async function generateMemberId(db: Db, clubId: string): Promise<string> {
  const clubsCol = db.collection("clubs");
  const club = await clubsCol.findOne({ id: clubId });
  if (!club) throw new Error("Club not found");

  const shortName = (club.shortName as string | undefined) || "CLB";

  const updateRes = await clubsCol.findOneAndUpdate(
    { id: clubId },
    { $inc: { memberSequence: 1 } },
    { returnDocument: "after", upsert: false },
  );

  // MongoDB driver v5+: result is the document directly; v4: { value: doc }
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const updatedDoc = (updateRes as any)?.value ?? updateRes;
  const sequence = updatedDoc?.memberSequence;

  if (sequence == null) {
    throw new Error("Failed to generate member sequence");
  }

  return `${shortName}-${String(sequence).padStart(7, "0")}`;
}

// ── POST ──────────────────────────────────────────────────────────────────────

async function POST_handler(
  request: NextRequest,
  { params }: { params: Promise<{ clubId: string }> },
) {
  try {
    const { clubId: clubSlug } = await params;

    const body = (await request.json()) as SelfRegistrationBody;
    const { token, personalInfo, contact, address } = body;

    // ── Basic field validation ─────────────────────────────────────────────────
    // No token = open registration from the club's Join page (unless the club is invite-only).
    if (!token) {
      const limited = rateLimitResponse(request, "club-register");
      if (limited) return limited;
    }

    if (!personalInfo?.firstName?.trim() || !personalInfo?.lastName?.trim()) {
      return NextResponse.json({ error: "First and last name are required" }, { status: 400 });
    }

    if (!personalInfo?.dateOfBirth) {
      return NextResponse.json({ error: "Date of birth is required" }, { status: 400 });
    }

    if (!personalInfo?.gender) {
      return NextResponse.json({ error: "Gender is required" }, { status: 400 });
    }

    if (!contact?.email?.trim()) {
      return NextResponse.json({ error: "Email address is required" }, { status: 400 });
    }

    if (!contact?.emergencyContact?.name?.trim() || !contact?.emergencyContact?.phone?.trim()) {
      return NextResponse.json(
        { error: "Emergency contact name and phone are required" },
        { status: 400 },
      );
    }

    const client = await clientPromise;
    const db = client.db(getDatabaseName());

    // ── Re-validate the invite token, or check open registration ──────────────
    let inviteDoc: Record<string, unknown> | null = null;
    let inviteRoles: string[] | undefined;
    let seasonYear: string;
    if (token) {
      inviteDoc = (await db.collection("club_invite_tokens").findOne({ token, clubSlug })) as Record<string, unknown> | null;
      if (!inviteDoc) {
        return NextResponse.json({ error: "Invite link not found or does not belong to this club" }, { status: 404 });
      }
      if (inviteDoc.status === "revoked") {
        return NextResponse.json({ error: "This invite link has been revoked" }, { status: 410 });
      }
      if (new Date(inviteDoc.expiresAt as string) < new Date()) {
        return NextResponse.json({ error: "This invite link has expired" }, { status: 410 });
      }
      if (typeof inviteDoc.maxUses === "number" && (inviteDoc.useCount as number) >= inviteDoc.maxUses) {
        return NextResponse.json({ error: "This invite link has reached its maximum number of uses" }, { status: 410 });
      }
      inviteRoles = inviteDoc.roles as string[] | undefined;
      seasonYear = inviteDoc.seasonYear as string;
    } else {
      const open = await loadOpenRegistration(db, clubSlug);
      if (!open.ok) return NextResponse.json({ error: open.error }, { status: open.status });
      seasonYear = open.seasonYear;
    }

    // ── Resolve club ──────────────────────────────────────────────────────────
    const club = await db.collection("clubs").findOne({
      $or: [{ slug: clubSlug }, { id: clubSlug }],
    });
    if (!club) {
      return NextResponse.json({ error: "Club not found" }, { status: 404 });
    }

    const canonicalClubId = club.id as string;
    const clubName = club.name as string;

    // ── The extra detail from the detailed form, checked against this club's own lists (Admin > Categories) ──
    const roleIdsRaw = (body as { membership?: { membershipRoleIds?: unknown } }).membership?.membershipRoleIds;
    const roleIds = Array.isArray(roleIdsRaw) ? [...new Set(roleIdsRaw.filter((x): x is string => typeof x === "string"))].slice(0, 10) : [];
    const extra = body as SelfRegistrationBody & { membership?: { membershipTypeId?: string; membershipRoleIds?: string[] }; chosenFeeIds?: string[]; photoUrl?: string; medical?: Record<string, unknown>; consent?: boolean };
    const lists = await activeLists(db, canonicalClubId);
    const inList = (key: keyof typeof lists, v: unknown) => v === undefined || v === null || v === "" || lists[key].length === 0 || lists[key].some((o) => o.id === v || o.name === v);
    const badList =
      !inList("salutation", personalInfo.salutation) ? "Salutation" :
      !inList("gender", personalInfo.gender) ? "Gender" :
      !inList("relationship", contact.emergencyContact.relationship) ? "Emergency contact relationship" :
      !inList("state", address?.state) ? "State" :
      !inList("membershipType", extra.membership?.membershipTypeId) ? "Membership type" :
      !roleIds.every((id) => inList("membershipRole", id)) ? "Membership role" :
      !inList("insurer", (extra.medical?.privateHealth as { provider?: string } | undefined)?.provider) ? "Insurance provider" : null;
    if (badList) return NextResponse.json({ error: `${badList} isn't one of this club's options. Please choose from the list.` }, { status: 400 });
    const lists0 = lists.membershipRole;
    if (lists0.length > 0 && roleIds.length === 0) return NextResponse.json({ error: "Please choose what you will do at the club." }, { status: 400 });
    const kinds = roleIds.map((id) => roleKind(lists0.find((o) => o.id === id)?.name ?? id));
    const selectedRole = primaryUserRole(kinds);
    const roleDef = ROLE_DEFINITIONS[selectedRole];
    if (!roleDef) return NextResponse.json({ error: "Unknown role" }, { status: 400 });
    if (inviteRoles && inviteRoles.length > 0 && !inviteRoles.includes(selectedRole)) {
      return NextResponse.json({ error: "That isn't permitted by this invite link" }, { status: 400 });
    }
    if (extra.consent !== true) return NextResponse.json({ error: "Please confirm the declaration to register." }, { status: 400 });
    const text = (v: unknown, max = 500) => (typeof v === "string" ? v.trim().slice(0, max) : "");
    const ph = (extra.medical?.privateHealth ?? {}) as Record<string, unknown>;
    const medical = extra.medical ? {
      conditions: text(extra.medical.conditions), medications: text(extra.medical.medications), allergies: text(extra.medical.allergies),
      doctorName: text(extra.medical.doctorName, 100), doctorPhone: text(extra.medical.doctorPhone, 30),
      privateHealth: { provider: text(ph.provider, 100), memberNumber: text(ph.memberNumber, 40) },
    } : null;

    // ── Duplicate email guard (within this club) ───────────────────────────────
    const emailLower = contact.email.trim().toLowerCase();
    const existingMember = await db.collection("members").findOne({
      "membership.clubId": canonicalClubId,
      "contact.email": emailLower,
    });

    if (existingMember) {
      return NextResponse.json(
        {
          error: "A member with this email address is already registered with this club",
          existingMemberId: existingMember.memberId,
        },
        { status: 409 },
      );
    }

    // ── Generate memberId ─────────────────────────────────────────────────────
    const memberId = await generateMemberId(db, canonicalClubId);

    const associationId =
      (club.parentAssociationId as string | undefined) ??
      (club.associationId as string | undefined) ??
      null;

    const displayName = `${personalInfo.firstName.trim()} ${personalInfo.lastName.trim()}`;
    const now = new Date().toISOString();

    // ── Insert member document ────────────────────────────────────────────────
    await db.collection("members").insertOne({
      memberId,
      clubId: canonicalClubId,
      associationId,

      personalInfo: {
        salutation:  personalInfo.salutation ?? null,
        firstName:   personalInfo.firstName.trim(),
        lastName:    personalInfo.lastName.trim(),
        displayName,
        dateOfBirth: personalInfo.dateOfBirth,
        gender:      personalInfo.gender,
        photoUrl:    /^\/(uploads\/players\/reg-[A-Za-z0-9._-]{1,100}|avatars\/avatar-\d{1,2}\.svg)$/.test(String(extra.photoUrl ?? "")) ? extra.photoUrl : null,
      },

      contact: {
        email:  emailLower,
        phone:  contact.phone  ?? null,
        mobile: contact.mobile ?? null,
        emergencyContact: {
          name:         contact.emergencyContact.name.trim(),
          relationship: contact.emergencyContact.relationship,
          phone:        contact.emergencyContact.phone.trim(),
          email:        contact.emergencyContact.email ?? null,
        },
      },

      address: {
        street:   address?.street   ?? "",
        suburb:   address?.suburb   ?? "",
        state:    address?.state    ?? "",
        postcode: address?.postcode ?? "",
        country:  address?.country  ?? "Australia",
      },

      membership: {
        clubId:          canonicalClubId,
        associationId,
        joinDate:        now,
        membershipTypes: extra.membership?.membershipTypeId ? [extra.membership.membershipTypeId] : [],
        status:          "Active",
        expiryDate:      null,
        renewalDate:     null,
      },

      roles:   [],
      teams:   [],
      userId:  null,
      medical,
      // What they asked for; the club confirms roles when it approves the registration.
      requestedMembershipRoles: roleIds,
      consent: { acceptedAt: now },
      notes:   null,

      // Source tracking — distinguishes self-registered from admin-created
      ...(inviteDoc ? { registeredViaToken: inviteDoc.tokenId } : {}),
      registrationSource: inviteDoc ? "invite-link" : "public-join",

      createdAt: now,
      updatedAt: now,
      createdBy: "self-registration",
      updatedBy: null,
    });
    await recordMemberChange(db, { memberId, clubId: canonicalClubId, action: "create", reason: "Registered through the club page" });

    // ── Resolve fee for the selected role ─────────────────────────────────────
    // Fees come from the fee schedule (club and every association above it) for what this member will do and their age.
    const levels = await loadLevels(db, club);
    const quote = quoteFor(levels, { kinds, dateOfBirth: personalInfo.dateOfBirth, season: Number(seasonYear) || new Date().getFullYear() });
    const chosen = Array.isArray(extra.chosenFeeIds) ? extra.chosenFeeIds.filter((x): x is string => typeof x === "string") : undefined;
    const pay = payable(quote, chosen);
    const feeAmountCents: number | undefined = pay.lines.length ? Math.round(pay.totalDollars * 100) : undefined;
    const feeDescription: string | undefined = pay.lines.length ? `${quote.categoryLabel} registration: ${pay.lines.map((l) => l.name).join(", ")}` : undefined;
    const gstIncluded: boolean | undefined = pay.lines.length ? pay.lines.every((l) => l.gstIncluded) : undefined;

    // ── Create role request ───────────────────────────────────────────────────
    const requiresFee = (feeAmountCents ?? 0) > 0;
    const requestStatus: "pending_payment" | "awaiting_approval" | "no_role_request" =
      roleDef.requiresApproval
        ? requiresFee
          ? "pending_payment"
          : "awaiting_approval"
        : "no_role_request";

    let requestId: string | null = null;

    if (roleDef.requiresApproval) {
      requestId = `req-${uuidv4()}`;
      await db.collection("role_requests").insertOne({
        requestId,
        memberId,
        memberName: displayName,
        accountType: "member",
        requestedRole: selectedRole,
        scopeType: "club",
        scopeId: canonicalClubId,
        scopeName: clubName,
        seasonYear,
        status: requestStatus,
        requiresFee,
        registrationCategory: quote.category,
        feeLines: pay.lines,
        ...(feeAmountCents !== undefined ? { feeAmountCents } : {}),
        ...(feeDescription !== undefined ? { feeDescription } : {}),
        ...(gstIncluded    !== undefined ? { gstIncluded }    : {}),
        registrationSource: inviteDoc ? "invite-link" : "public-join",
        ...(inviteDoc ? { inviteTokenId: inviteDoc.tokenId } : {}),
        notes: null,
        submittedAt: now,
        reviewedAt: null,
        reviewedBy: null,
        reviewNote: null,
      });
    }

    // ── Increment token use count ─────────────────────────────────────────────
    if (inviteDoc) {
      await db.collection("club_invite_tokens").updateOne(
        { tokenId: inviteDoc.tokenId },
        { $inc: { useCount: 1 } },
      );
    }

    // ── Fire-and-forget confirmation email ────────────────────────────────────
    const emailPayload = buildRegistrationConfirmationEmail({
      firstName:      personalInfo.firstName.trim(),
      memberId,
      clubName,
      membershipType: getRoleLabel(selectedRole),
      season:         seasonYear,
    });
    sendEmail({ to: emailLower, ...emailPayload }).catch((err) =>
      console.error("Registration confirmation email failed:", err),
    );

    // ── Return result ─────────────────────────────────────────────────────────
    const result: RegistrationResult = {
      memberId,
      requestId,
      status:      requestStatus,
      requiresFee,
      clubName,
      seasonYear,
      ...(feeAmountCents !== undefined ? { feeAmountCents } : {}),
      ...(feeDescription !== undefined ? { feeDescription } : {}),
    };

    return NextResponse.json(result, { status: 201 });
  } catch (error: unknown) {
    console.error("💥 self-registration POST error:", error);
    return NextResponse.json({ error: "Failed to complete registration" }, { status: 500 });
  }
}

export const POST = auditedRoute(POST_handler);
