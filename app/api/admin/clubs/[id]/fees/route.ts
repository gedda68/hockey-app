// app/api/admin/clubs/[id]/fees/route.ts

import { auditedRoute } from "@/lib/audit/auditedRoute";
import { areaGuard } from "@/lib/access/enforce";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import {
  requirePermission,
  requireResourceAccess,
} from "@/lib/auth/middleware";

interface FeeItem {
  id: string;
  name: string;
  amount: number;
  description?: string;
  isActive: boolean;
}

interface FeesStructure {
  [key: string]: FeeItem[];
}

export async function GET(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const areaDenied = await areaGuard("fees", "GET");
  if (areaDenied) return areaDenied;

  try {
    const { id } = await params;

    const { response: authRes } = await requirePermission(request, "club.fees");
    if (authRes) return authRes;
    const { response: scopeRes } = await requireResourceAccess(
      request,
      "club",
      id,
    );
    if (scopeRes) return scopeRes;

    const client = await clientPromise;
    const db = client.db();

    const club = await db
      .collection("clubs")
      .findOne({ $or: [{ slug: id }, { id }] });

    if (!club) {
      return NextResponse.json({ error: "Club not found" }, { status: 404 });
    }

    const fees: FeesStructure = club.fees || {};
    return NextResponse.json({ fees });
  } catch (error) {
    console.error("GET /api/admin/clubs/[id]/fees error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}

async function PUT_handler(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> },
) {
  const areaDenied = await areaGuard("fees", "PUT");
  if (areaDenied) return areaDenied;

  try {
    const { id } = await params;

    const { response: authRes } = await requirePermission(request, "club.fees");
    if (authRes) return authRes;
    const { response: scopeRes } = await requireResourceAccess(
      request,
      "club",
      id,
    );
    if (scopeRes) return scopeRes;

    const body = await request.json();
    const fees: FeesStructure = body.fees;

    if (!fees || typeof fees !== "object") {
      return NextResponse.json({ error: "Invalid fees data" }, { status: 400 });
    }

    const client = await clientPromise;
    const db = client.db();

    const result = await db.collection("clubs").updateOne(
      { $or: [{ slug: id }, { id }] },
      { $set: { fees, updatedAt: new Date().toISOString() } },
    );

    if (result.matchedCount === 0) {
      return NextResponse.json({ error: "Club not found" }, { status: 404 });
    }

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("PUT /api/admin/clubs/[id]/fees error:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 },
    );
  }
}


export const PUT = auditedRoute(PUT_handler);
