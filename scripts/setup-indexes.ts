import "./load-env";

/**
 * scripts/setup-indexes.ts
 *
 * Creates all MongoDB indexes for the hockey-app database.
 * Run once after deployment or whenever the schema changes:
 *
 *   npm run setup:indexes
 *
 * Each index is created individually so one conflict does not abort the rest.
 * MongoDB silently no-ops if an identical index already exists.
 */

import { MongoClient, type Collection, type IndexDescription } from "mongodb";

const uri = process.env.MONGODB_URI;
if (!uri) {
  console.error("❌  MONGODB_URI is not set (.env or .env.local)");
  process.exit(1);
}

const DB_NAME = process.env.DB_NAME ?? "hockey-app";

// ── Helper: create one index, log result, never throw ────────────────────────
async function idx(
  col: Collection,
  spec: IndexDescription["key"],
  options: Record<string, unknown>,
  label: string
) {
  try {
    await col.createIndex(spec, options);
    console.log(`  ✔ ${label}`);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    // Code 85 = IndexOptionsConflict (same key, different name — already exists)
    // Code 86 = IndexKeySpecsConflict
    if (msg.includes("already exists")) {
      console.log(`  ⚠ ${label} — already exists (skipped)`);
    } else {
      console.warn(`  ✘ ${label} — ${msg}`);
    }
  }
}

// ── Main ──────────────────────────────────────────────────────────────────────
async function main() {
  const client = new MongoClient(uri!);

  try {
    await client.connect();
    const db = client.db(DB_NAME);
    console.log(`\n✅  Connected to MongoDB — database: "${DB_NAME}"\n`);

    // ── password_reset_tokens ─────────────────────────────────────────────
    const tokens = db.collection("password_reset_tokens");
    console.log("password_reset_tokens:");

    await idx(tokens, { expiresAt: 1 }, { expireAfterSeconds: 0 },
      "TTL index on expiresAt (auto-delete expired tokens)");

    await idx(tokens, { token: 1 }, { unique: true },
      "unique index on token");

    await idx(tokens, { email: 1 }, {},
      "index on email");

    // ── members ───────────────────────────────────────────────────────────
    const members = db.collection("members");
    console.log("\nmembers:");

    await idx(members, { memberId: 1 }, { unique: true },
      "unique index on memberId");

    await idx(members, { "contact.primaryEmail": 1 }, { sparse: true },
      "index on contact.primaryEmail");

    await idx(members, { "contact.email": 1 }, { sparse: true },
      "index on contact.email (legacy)");

    await idx(
      members,
      { "personalInfo.lastName": 1, "personalInfo.firstName": 1 },
      {},
      "compound index on lastName + firstName"
    );

    await idx(members, { clubId: 1 }, {},
      "index on clubId");

    // ── users ─────────────────────────────────────────────────────────────
    const users = db.collection("users");
    console.log("\nusers:");

    await idx(users, { userId: 1 }, { unique: true },
      "unique index on userId");

    await idx(users, { username: 1 }, { unique: true },
      "unique index on username");

    await idx(users, { email: 1 }, { sparse: true },
      "index on email");

    await idx(users, { clubId: 1 }, {},
      "index on clubId");

    // ── clubs ─────────────────────────────────────────────────────────────
    const clubs = db.collection("clubs");
    console.log("\nclubs:");

    await idx(clubs, { id: 1 }, { unique: true, sparse: true },
      "unique index on id");

    await idx(clubs, { slug: 1 }, { unique: true, sparse: true },
      "unique index on slug");

    await idx(clubs, { parentAssociationId: 1 }, {},
      "index on parentAssociationId");

    // ── associations ──────────────────────────────────────────────────────
    const assocs = db.collection("associations");
    console.log("\nassociations:");

    await idx(assocs, { associationId: 1 }, { unique: true },
      "unique index on associationId");

    await idx(assocs, { parentAssociationId: 1 }, {},
      "index on parentAssociationId");

    // ── club-registrations ────────────────────────────────────────────────
    const clubRegs = db.collection("club-registrations");
    console.log("\nclub-registrations:");

    await idx(clubRegs, { registrationId: 1 }, { unique: true },
      "unique index on registrationId");

    await idx(clubRegs, { memberId: 1, seasonYear: 1 }, {},
      "compound index on memberId + seasonYear");

    await idx(clubRegs, { clubId: 1, seasonYear: 1 }, {},
      "compound index on clubId + seasonYear");

    // ── association-registrations ─────────────────────────────────────────
    const assocRegs = db.collection("association-registrations");
    console.log("\nassociation-registrations:");

    await idx(assocRegs, { registrationId: 1 }, { unique: true },
      "unique index on registrationId");

    await idx(
      assocRegs,
      { memberId: 1, associationId: 1, seasonYear: 1 },
      {},
      "compound index on memberId + associationId + seasonYear"
    );

    // ── payments ──────────────────────────────────────────────────────────
    const payments = db.collection("payments");
    console.log("\npayments:");

    await idx(payments, { paymentId: 1 }, { unique: true },
      "unique index on paymentId");

    await idx(payments, { memberId: 1 }, {},
      "index on memberId");

    await idx(payments, { clubId: 1, seasonYear: 1 }, {},
      "compound index on clubId + seasonYear");

    // ── umpire_assignments ─────────────────────────────────────────────────
    const umpireAssignments = db.collection("umpire_assignments");
    console.log("\numpire_assignments:");

    await idx(
      umpireAssignments,
      { responseToken: 1 },
      { unique: true },
      "unique index on responseToken"
    );

    await idx(
      umpireAssignments,
      { fixtureId: 1, seasonCompetitionId: 1, slotIndex: 1 },
      { unique: true },
      "unique index on fixtureId + seasonCompetitionId + slotIndex"
    );

    await idx(
      umpireAssignments,
      { associationId: 1, allocationStatus: 1 },
      {},
      "compound index on associationId + allocationStatus"
    );

    // ── teams ─────────────────────────────────────────────────────────────
    const teams = db.collection("teams");
    console.log("\nteams:");

    await idx(teams, { teamId: 1 }, { unique: true },
      "unique index on teamId");

    await idx(teams, { clubId: 1, ageCategory: 1, season: 1 }, {},
      "compound index on clubId + ageCategory + season");

    await idx(teams, { clubId: 1, status: 1 }, {},
      "compound index on clubId + status");

    await idx(teams, { "roster.memberId": 1 }, {},
      "index on roster.memberId");

    await idx(teams, { season: 1, status: 1 }, {},
      "compound index on season + status");

    // ── members (teamRegistrations) ───────────────────────────────────────
    console.log("\nmembers (teamRegistrations):");

    await idx(members, { "teamRegistrations.teamId": 1 }, {},
      "index on teamRegistrations.teamId");

    await idx(
      members,
      {
        "teamRegistrations.clubId": 1,
        "teamRegistrations.ageCategory": 1,
        "teamRegistrations.status": 1,
      },
      {},
      "compound index on teamRegistrations.clubId + ageCategory + status"
    );

    // ── finance_accounts ──────────────────────────────────────────────────
    const financeAccounts = db.collection("finance_accounts");
    console.log("\nfinance_accounts:");

    await idx(
      financeAccounts,
      { scopeType: 1, scopeId: 1, code: 1 },
      { unique: true },
      "unique index on scopeType + scopeId + code"
    );

    await idx(
      financeAccounts,
      { scopeType: 1, scopeId: 1, type: 1 },
      {},
      "compound index on scopeType + scopeId + type"
    );

    // ── finance_cost_centres ──────────────────────────────────────────────
    const financeCostCentres = db.collection("finance_cost_centres");
    console.log("\nfinance_cost_centres:");

    await idx(
      financeCostCentres,
      { scopeType: 1, scopeId: 1, code: 1 },
      { unique: true },
      "unique index on scopeType + scopeId + code"
    );

    // ── income_ledger ──────────────────────────────────────────────────────
    const incomeLedger = db.collection("income_ledger");
    console.log("\nincome_ledger:");

    await idx(
      incomeLedger,
      { scopeType: 1, scopeId: 1, date: -1 },
      {},
      "compound index on scopeType + scopeId + date(desc)"
    );

    await idx(
      incomeLedger,
      { referenceType: 1, referenceId: 1 },
      { unique: true, sparse: true },
      "unique index on referenceType + referenceId"
    );

    await idx(
      incomeLedger,
      { stripePaymentIntentId: 1 },
      { sparse: true },
      "index on stripePaymentIntentId"
    );

    // ── expense_ledger ─────────────────────────────────────────────────────
    const expenseLedger = db.collection("expense_ledger");
    console.log("\nexpense_ledger:");

    await idx(
      expenseLedger,
      { scopeType: 1, scopeId: 1, date: -1 },
      {},
      "compound index on scopeType + scopeId + date(desc)"
    );

    await idx(
      expenseLedger,
      { referenceType: 1, referenceId: 1 },
      { unique: true, sparse: true },
      "unique index on referenceType + referenceId"
    );

    // ── competitions ──────────────────────────────────────────────────────
    const competitions = db.collection("competitions");
    console.log("\ncompetitions:");

    await idx(competitions, { competitionId: 1 }, { unique: true },
      "unique index on competitionId");

    await idx(competitions, { owningAssociationId: 1, status: 1 }, {},
      "compound index on owningAssociationId + status");

    // ── season_competitions ───────────────────────────────────────────────
    const seasonCompetitions = db.collection("season_competitions");
    console.log("\nseason_competitions:");

    await idx(seasonCompetitions, { seasonCompetitionId: 1 }, { unique: true },
      "unique index on seasonCompetitionId");

    await idx(seasonCompetitions, { competitionId: 1, season: 1 }, { unique: true },
      "unique index on competitionId + season");

    await idx(seasonCompetitions, { owningAssociationId: 1, season: 1, status: 1 }, {},
      "compound index on owningAssociationId + season + status");

    // ── association_umpire_payment_schedules ─────────────────────────────
    const umpirePay = db.collection("association_umpire_payment_schedules");
    console.log("\nassociation_umpire_payment_schedules:");

    await idx(umpirePay, { associationId: 1 }, { unique: true },
      "unique index on associationId");

    // ── umpire_match_payment_lines ────────────────────────────────────────
    const umpireLines = db.collection("umpire_match_payment_lines");
    console.log("\numpire_match_payment_lines:");

    await idx(umpireLines, { paymentLineId: 1 }, { unique: true },
      "unique index on paymentLineId");

    await idx(
      umpireLines,
      { associationId: 1, status: 1, createdAt: -1 },
      {},
      "compound index associationId + status + createdAt",
    );

    await idx(
      umpireLines,
      { fixtureId: 1, umpireId: 1, umpireType: 1 },
      { unique: true, partialFilterExpression: { status: "pending" } },
      "unique pending line per fixture + umpire + type",
    );

    // ── association_official_register (F1) ───────────────────────────────
    const officials = db.collection("association_official_register");
    console.log("\nassociation_official_register:");

    await idx(officials, { officialRecordId: 1 }, { unique: true },
      "unique index on officialRecordId");

    await idx(officials, { associationId: 1, displayName: 1 }, {},
      "index associationId + displayName");

    await idx(
      officials,
      { associationId: 1, umpireNumber: 1 },
      { unique: true, sparse: true },
      "unique associationId + umpireNumber (sparse)",
    );

    await idx(
      officials,
      { associationId: 1, memberId: 1 },
      { unique: true, sparse: true },
      "unique associationId + memberId (sparse)",
    );

    // ── member_playing_history (deep stats ledger) ────────────────────────
    const playingHistory = db.collection("member_playing_history");
    console.log("\nmember_playing_history:");

    await idx(playingHistory, { historyId: 1 }, { unique: true },
      "unique index on historyId");

    await idx(
      playingHistory,
      { memberId: 1, seasonYear: -1, date: -1 },
      {},
      "compound memberId + seasonYear + date (list/summarize)",
    );

    // ── association_venues (Epic V1) ───────────────────────────────────────
    const assocVenues = db.collection("association_venues");
    console.log("\nassociation_venues:");

    await idx(assocVenues, { venueId: 1 }, { unique: true },
      "unique index on venueId");

    await idx(assocVenues, { associationId: 1, name: 1 }, {},
      "index associationId + name");

    await idx(assocVenues, { associationId: 1, status: 1 }, {},
      "index associationId + status");

    // ── league_fixtures (Epic V2 — pitch overlap / admin queries) ───────────
    const leagueFixtures = db.collection("league_fixtures");
    console.log("\nleague_fixtures:");

    await idx(
      leagueFixtures,
      { owningAssociationId: 1, pitchId: 1, published: 1, scheduledStart: 1 },
      {},
      "compound owningAssociationId + pitchId + published + scheduledStart",
    );

    // ── pitch_calendar_entries (Epic V3 — public week view + admin blocks) ─
    const pitchCal = db.collection("pitch_calendar_entries");
    console.log("\npitch_calendar_entries:");

    await idx(pitchCal, { entryId: 1 }, { unique: true }, "unique entryId");

    await idx(
      pitchCal,
      { associationId: 1, scheduledStart: 1 },
      {},
      "associationId + scheduledStart",
    );

    await idx(
      pitchCal,
      { associationId: 1, venueId: 1, pitchId: 1, scheduledStart: 1 },
      {},
      "associationId + venueId + pitchId + scheduledStart",
    );

    // ── partner_strip_click_daily (Epic O4 — privacy-safe sponsor strip) ───
    const partnerClicks = db.collection("partner_strip_click_daily");
    console.log("\npartner_strip_click_daily:");

    await idx(
      partnerClicks,
      { scopeType: 1, scopeId: 1, partnerRef: 1, day: 1 },
      { unique: true },
      "unique scopeType + scopeId + partnerRef + day",
    );

    await idx(
      partnerClicks,
      { scopeType: 1, scopeId: 1, day: -1 },
      {},
      "scopeType + scopeId + day (range reports)",
    );

    // ── club_volunteer_duty_leads (Epic O3 — duty roster / light CRM) ──────
    const volDuty = db.collection("club_volunteer_duty_leads");
    console.log("\nclub_volunteer_duty_leads:");

    await idx(volDuty, { leadId: 1 }, { unique: true }, "unique leadId");

    await idx(
      volDuty,
      { clubId: 1, createdAt: -1 },
      {},
      "clubId + createdAt (newest first)",
    );

    await idx(volDuty, { clubId: 1, status: 1 }, {}, "clubId + status");

    // ── communication_hub_settings (Epic O2 — tenant comms hub) ───────────
    const commHub = db.collection("communication_hub_settings");
    console.log("\ncommunication_hub_settings:");

    await idx(
      commHub,
      { scopeType: 1, scopeId: 1 },
      { unique: true },
      "unique scopeType + scopeId",
    );

    // ── coach_team_analytics (season rollups) ─────────────────────────────
    const coachAnalytics = db.collection("coach_team_analytics");
    console.log("\ncoach_team_analytics:");

    await idx(coachAnalytics, { analyticsId: 1 }, { unique: true },
      "unique index on analyticsId");

    await idx(
      coachAnalytics,
      { coachUserId: 1, seasonYear: -1, updatedAt: -1 },
      { sparse: true },
      "compound coachUserId + seasonYear + updatedAt (sparse)",
    );

    await idx(
      coachAnalytics,
      { coachMemberId: 1, seasonYear: -1, updatedAt: -1 },
      { sparse: true },
      "compound coachMemberId + seasonYear + updatedAt (sparse)",
    );

    // ── platform_audit_log (change history, per organisation and per record) ──
    const audit = db.collection("platform_audit_log");
    console.log("\nplatform_audit_log:");
    await idx(audit, { timestamp: -1 }, {}, "timestamp desc");
    await idx(audit, { "scope.clubId": 1, timestamp: -1 }, {}, "scope.clubId + timestamp");
    await idx(audit, { "scope.associationId": 1, timestamp: -1 }, {}, "scope.associationId + timestamp");
    await idx(audit, { "actorScope.clubId": 1, timestamp: -1 }, {}, "actorScope.clubId + timestamp");
    await idx(audit, { "actorScope.associationId": 1, timestamp: -1 }, {}, "actorScope.associationId + timestamp");
    await idx(audit, { resourceType: 1, resourceId: 1, timestamp: -1 }, {}, "resourceType + resourceId + timestamp");
    await idx(audit, { userId: 1, timestamp: -1 }, {}, "userId + timestamp");

    // ── privacy_requests (access, correction and erasure requests) ────────
    const privacy = db.collection("privacy_requests");
    console.log("\nprivacy_requests:");
    await idx(privacy, { requestId: 1 }, { unique: true }, "unique requestId");
    await idx(privacy, { status: 1, dueAt: 1 }, {}, "status + dueAt");
    await idx(privacy, { subjectMemberId: 1, createdAt: -1 }, {}, "subjectMemberId + createdAt");

    const transfers = db.collection("transfers");
    console.log("\ntransfers:");
    await idx(transfers, { transferId: 1 }, { unique: true }, "unique transferId");
    await idx(transfers, { memberId: 1, status: 1 }, {}, "memberId + status");
    await idx(transfers, { fromClubId: 1, toClubId: 1 }, {}, "fromClubId + toClubId");

    const incidents = db.collection("privacy_incidents");
    console.log("\nprivacy_incidents:");
    await idx(incidents, { incidentId: 1 }, { unique: true }, "unique incidentId");
    await idx(incidents, { status: 1, becameAwareAt: -1 }, {}, "status + becameAwareAt");
    await idx(incidents, { associationId: 1, clubId: 1 }, {}, "associationId + clubId");

    const consents = db.collection("guardian_consents");
    console.log("\nguardian_consents:");
    await idx(consents, { consentId: 1 }, { unique: true }, "unique consentId");
    await idx(consents, { memberId: 1, grantedAt: -1 }, {}, "memberId + grantedAt");
    await idx(consents, { guardianMemberId: 1 }, {}, "guardianMemberId");

    const cases = db.collection("integrity_cases");
    console.log("\nintegrity_cases:");
    await idx(cases, { caseId: 1 }, { unique: true }, "unique caseId");
    await idx(cases, { level: 1, clubId: 1, associationId: 1 }, {}, "level + clubId + associationId");
    await idx(cases, { complainantId: 1 }, {}, "complainantId");
    await idx(cases, { respondentId: 1 }, {}, "respondentId");

    const orders = db.collection("protection_orders");
    console.log("\nprotection_orders:");
    await idx(orders, { orderId: 1 }, { unique: true }, "unique orderId");
    await idx(orders, { status: 1, protectedMemberId: 1, restrainedMemberId: 1 }, {}, "status + protectedMemberId + restrainedMemberId");

    const drafts = db.collection("drafts");
    console.log("\ndrafts:");
    await idx(drafts, { draftId: 1 }, { unique: true }, "unique draftId");
    await idx(drafts, { associationId: 1, season: 1 }, { unique: true }, "one draft per association and season");

    const draftEntries = db.collection("draft_entries");
    console.log("\ndraft_entries:");
    await idx(draftEntries, { entryId: 1 }, { unique: true }, "unique entryId");
    await idx(draftEntries, { draftId: 1, memberId: 1 }, {}, "draftId + memberId");
    await idx(draftEntries, { associationId: 1, memberId: 1, season: 1 }, {}, "associationId + memberId + season");

    const draftContracts = db.collection("draft_contracts");
    console.log("\ndraft_contracts:");
    await idx(draftContracts, { contractId: 1 }, { unique: true }, "unique contractId");
    await idx(draftContracts, { memberId: 1, associationId: 1, status: 1 }, {}, "memberId + associationId + status");
    await idx(draftContracts, { clubId: 1, status: 1 }, {}, "clubId + status");

    const draftTrades = db.collection("draft_trades");
    console.log("\ndraft_trades:");
    await idx(draftTrades, { tradeId: 1 }, { unique: true }, "unique tradeId");
    await idx(draftTrades, { draftId: 1, status: 1 }, {}, "draftId + status");

    // ── payments, finance and shop ────────────────────────────────────────
    const attempts = db.collection("payment_attempts");
    console.log("\npayment_attempts:");
    await idx(attempts, { attemptId: 1 }, { unique: true }, "unique attemptId");
    await idx(attempts, { providerRef: 1 }, { sparse: true }, "providerRef (webhook lookup)");

    const paySettings = db.collection("payment_settings");
    console.log("\npayment_settings:");
    await idx(paySettings, { scopeType: 1, scopeId: 1 }, { unique: true }, "one per organisation");

    const finEntries = db.collection("finance_entries");
    console.log("\nfinance_entries:");
    await idx(finEntries, { entryId: 1 }, { unique: true }, "unique entryId");
    await idx(finEntries, { scopeType: 1, scopeId: 1, date: 1 }, {}, "scope + date");

    const finBudgets = db.collection("finance_budgets");
    console.log("\nfinance_budgets:");
    await idx(finBudgets, { scopeType: 1, scopeId: 1, year: 1 }, { unique: true }, "one budget per scope and year");

    const shopProducts = db.collection("shop_products");
    console.log("\nshop_products:");
    await idx(shopProducts, { productId: 1 }, { unique: true }, "unique productId");
    await idx(shopProducts, { scopeType: 1, scopeId: 1, status: 1 }, {}, "scope + status");

    const shopStock = db.collection("shop_stock");
    console.log("\nshop_stock:");
    await idx(shopStock, { productId: 1, variantId: 1 }, { unique: true }, "productId + variantId");

    const shopOrders = db.collection("shop_orders");
    console.log("\nshop_orders:");
    await idx(shopOrders, { orderId: 1 }, { unique: true }, "unique orderId");
    await idx(shopOrders, { scopeType: 1, scopeId: 1, createdAt: -1 }, {}, "scope + newest first");
    await idx(shopOrders, { memberId: 1 }, { sparse: true }, "memberId");

    const shopTickets = db.collection("shop_tickets");
    console.log("\nshop_tickets:");
    await idx(shopTickets, { code: 1 }, { unique: true }, "unique code (door scan)");
    await idx(shopTickets, { orderId: 1 }, {}, "orderId");
    await idx(shopTickets, { scopeType: 1, scopeId: 1, productId: 1 }, {}, "scope + product");

    const shopRates = db.collection("shop_rates");
    console.log("\nshop_rates:");
    await idx(shopRates, { scopeType: 1, scopeId: 1 }, { unique: true }, "one rate table per organisation");

    const shopImages = db.collection("shop_images");
    console.log("\nshop_images:");
    await idx(shopImages, { imageId: 1 }, { unique: true }, "unique imageId");

    const snaps = db.collection("report_snapshots");
    console.log("\nreport_snapshots:");
    await idx(snaps, { snapshotId: 1 }, { unique: true }, "unique snapshotId");
    await idx(snaps, { scopeType: 1, scopeId: 1, kind: 1, createdAt: -1 }, {}, "scope + kind + newest first");
    await idx(snaps, { auto: 1, month: 1, scopeType: 1, scopeId: 1, kind: 1 }, {}, "monthly archive lookup");

    const targets = db.collection("report_targets");
    console.log("\nreport_targets:");
    await idx(targets, { scopeType: 1, scopeId: 1 }, { unique: true }, "one growth-target starting point per organisation");

    const leaving = db.collection("member_leaving");
    console.log("\nmember_leaving:");
    await idx(leaving, { scopeType: 1, scopeId: 1, season: 1, memberId: 1 }, { unique: true }, "one reason per person per season per organisation");

    const outbox = db.collection("training_outbox");
    console.log("\ntraining_outbox:");
    await idx(outbox, { createdAt: -1 }, {}, "newest first");

    console.log("\n🎉  Index setup complete.\n");
  } catch (err) {
    console.error("❌  Fatal error:", err);
    process.exit(1);
  } finally {
    await client.close();
  }
}

main();
