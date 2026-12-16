// POST — O4 privacy-safe partner strip outbound click (aggregated daily counts only).

import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import clientPromise from "@/lib/mongodb";
import { cleanSource, isAutomated } from "@/lib/sponsors/track";
import {
  loadPartnersForPublicScope,
  partnerRefFromRow,
  PARTNER_STRIP_CLICK_COLLECTION,
  utcDayString,
} from "@/lib/analytics/partnerStripClick";

const BodySchema = z.object({
  scopeType: z.enum(["association", "club"]),
  scopeId: z.string().min(1).max(200).trim(),
  slot: z.number().int().min(0).max(23),
  source: z.string().optional(),
  member: z.boolean().optional(),
});

export async function POST(request: NextRequest) {
  try {
    let json: unknown;
    try {
      json = await request.json();
    } catch {
      return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
    }

    const parsed = BodySchema.safeParse(json);
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Validation error", details: parsed.error.flatten() },
        { status: 400 },
      );
    }

    const { scopeType, scopeId, slot } = parsed.data;
    const source = cleanSource(parsed.data.source);
    if (isAutomated(request.headers.get("user-agent"))) return NextResponse.json({ ok: true });

    const client = await clientPromise;
    const db = client.db(dbName());

    const partners = await loadPartnersForPublicScope(db, scopeType, scopeId, parsed.data.member ? "adult" : "public", source);
    if (!partners?.length) {
      return NextResponse.json({ error: "Unknown scope or no partners" }, { status: 404 });
    }

    const row = partners[slot];
    if (!row?.url?.trim()) {
      return NextResponse.json({ error: "Invalid slot or no outbound URL" }, { status: 400 });
    }

    const partnerRef = partnerRefFromRow(row.name, row.url);
    const day = utcDayString();
    const label = row.name.trim().slice(0, 120);
    const now = new Date().toISOString();

    await db.collection(PARTNER_STRIP_CLICK_COLLECTION).updateOne(
      { scopeType, scopeId, partnerRef, day, source },
      {
        $inc: { clicks: 1 },
        $set: { label, updatedAt: now },
        $setOnInsert: {
          createdAt: now,
        },
      },
      { upsert: true },
    );

    return NextResponse.json({ ok: true });
  } catch (e) {
    console.error("POST partner-strip-click error:", e);
    return NextResponse.json(
      { error: e instanceof Error ? e.message : String(e) },
      { status: 500 },
    );
  }
}
