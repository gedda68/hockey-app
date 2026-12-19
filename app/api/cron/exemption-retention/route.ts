// GET /api/cron/exemption-retention — deletes exemption evidence once its retention period has passed.
// The request record and its steps stay (they are the decision history); only the files go.
// Auth: Bearer CRON_SECRET (Vercel sends this) or ?secret=.

import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { logPlatformAudit } from "@/lib/audit/platformAuditLog";
import { attentionEmail, runPrivacyMaintenance } from "@/lib/privacy/maintenance";
import { APP_URL, sendEmail } from "@/lib/email/client";
import { loggedCron } from "@/lib/health/cronLog";

async function GET_handler(request: NextRequest) {
  const secret = String(process.env.CRON_SECRET ?? "").trim();
  if (!secret) return NextResponse.json({ error: "CRON_SECRET is not configured" }, { status: 503 });
  const given = request.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? new URL(request.url).searchParams.get("secret");
  if (given !== secret) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const db = (await clientPromise).db(dbName());
  const now = new Date().toISOString();
  const due = await db.collection("exemption_evidence").find({ retainUntil: { $lte: now } }, { projection: { evidenceId: 1, exemptionId: 1 } }).toArray();
  if (due.length) {
    await db.collection("exemption_evidence").deleteMany({ evidenceId: { $in: due.map((d) => d.evidenceId) } });
    for (const exId of new Set(due.map((d) => String(d.exemptionId)))) {
      await db.collection("selection_exemptions").updateOne({ exemptionId: exId }, { $set: { evidence: [], evidencePurgedAt: now } });
    }
    await logPlatformAudit({ userId: "system", category: "deletion", action: "exemption.evidence.purge", resourceType: "exemption_evidence", resourceId: "retention", summary: `Deleted ${due.length} evidence file(s) past retention` });
  }

  // Credential evidence: same rule, separate store.
  const dueCreds = await db.collection("credential_evidence").find({ retainUntil: { $lte: now } }, { projection: { evidenceId: 1, credentialId: 1 } }).toArray();
  if (dueCreds.length) {
    await db.collection("credential_evidence").deleteMany({ evidenceId: { $in: dueCreds.map((d) => d.evidenceId) } });
    for (const cId of new Set(dueCreds.map((d) => String(d.credentialId)))) {
      await db.collection("member_credentials").updateOne({ credentialId: cId }, { $set: { evidence: [], evidencePurgedAt: now } });
    }
    await logPlatformAudit({ userId: "system", category: "deletion", action: "credential.evidence.purge", resourceType: "credential_evidence", resourceId: "retention", summary: `Deleted ${dueCreds.length} credential evidence file(s) past retention` });
  }

  // Privacy housekeeping: expired notifications, old closed request records, and a nudge about requests nearing their deadline.
  const privacy = await runPrivacyMaintenance(db, new Date());
  const officer = String(process.env.PRIVACY_OFFICER_EMAIL ?? "").trim();
  const mail = attentionEmail(privacy.attention, new Date(), APP_URL);
  if (officer && mail) await sendEmail({ to: officer, subject: mail.subject, html: `<pre style="font-family:inherit">${mail.text.replace(/[<&]/g, (c) => (c === "<" ? "&lt;" : "&amp;"))}</pre>`, text: mail.text }).catch(() => undefined);
  return NextResponse.json({ purged: due.length, purgedCredentialFiles: dueCreds.length, privacy: privacy.result });
}

export const GET = loggedCron("exemption-retention", GET_handler);
