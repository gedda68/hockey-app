// app/api/admin/config/gender/route.ts
// CRUD API for config_gender

import { archiveDelete } from "@/lib/audit/archiveDelete";
import { dbName } from "@/lib/dbName";
import { NextRequest, NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { requirePermission } from "@/lib/auth/middleware";

// GET - List all gender options
export async function GET(request: NextRequest) {
  try {
    const { response: authRes } = await requirePermission(
      request,
      "system.settings",
    );
    if (authRes) return authRes;

    const client = await clientPromise;
    const db = client.db(dbName());

    const { searchParams } = new URL(request.url);
    const activeOnly = searchParams.get("activeOnly") === "true";

    const query = activeOnly ? { isActive: true } : {};

    const genders = await db
      .collection("config")
      .find(query)
      .sort({ displayOrder: 1, name: 1 })
      .limit(10000).toArray();

    return NextResponse.json(genders);
  } catch (error: unknown) {
    console.error("Error fetching genders:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}

// POST - Create new gender option
export async function POST(request: NextRequest) {
  try {
    const { response: authRes } = await requirePermission(
      request,
      "system.settings",
    );
    if (authRes) return authRes;

    const client = await clientPromise;
    const db = client.db(dbName());

    const body = await request.json();

    if (!body.name) {
      return NextResponse.json({ error: "Name is required" }, { status: 400 });
    }

    // Check for duplicate
    const existing = await db.collection("config").findOne({
      name: { $regex: new RegExp(`^${body.name}$`, "i") },
      configType: "gender",
    });

    if (existing) {
      return NextResponse.json(
        { error: "This gender option already exists" },
        { status: 409 },
      );
    }

    const Id = `gender-${Date.now()}-${Math.random()
      .toString(36)
      .substr(2, 9)}`;

    const lastGender = await db
      .collection("config")
      .find()
      .sort({ displayOrder: -1 })
      .limit(1)
      .toArray();

    const nextOrder =
      lastGender.length > 0 ? lastGender[0].displayOrder + 1 : 1;

    const gender = {
      Id,
      name: body.name,
      isActive: body.isActive !== false,
      displayOrder: body.displayOrder || nextOrder,
      usageCount: 0,
      lastUsed: null,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
      createdBy: body.createdBy || "admin",
    };

    await db
      .collection("config")
      .insertOne({ ...gender, configType: "gender" });

    console.log(`✅ Created gender option: ${gender.name}`);

    return NextResponse.json(gender, { status: 201 });
  } catch (error: unknown) {
    console.error("Error creating gender:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}

// PUT - Update gender option
export async function PUT(request: NextRequest) {
  try {
    const { response: authRes } = await requirePermission(
      request,
      "system.settings",
    );
    if (authRes) return authRes;

    const client = await clientPromise;
    const db = client.db(dbName());

    const body = await request.json();

    if (!body.genderId) {
      return NextResponse.json(
        { error: "genderId is required" },
        { status: 400 },
      );
    }

    const updateData: Record<string, unknown> = {
      updatedAt: new Date().toISOString(),
    };

    if (body.name !== undefined) updateData.name = body.name;
    if (body.isActive !== undefined) updateData.isActive = body.isActive;
    if (body.displayOrder !== undefined)
      updateData.displayOrder = body.displayOrder;

    const result = await db
      .collection("config")
      .updateOne({ Id: body.Id, configType: "gender" }, { $set: updateData });

    if (result.matchedCount === 0) {
      return NextResponse.json(
        { error: "Gender option not found" },
        { status: 404 },
      );
    }

    const updated = await db
      .collection("config")
      .findOne({ Id: body.Id, configType: "gender" });

    console.log(`✅ Updated gender: ${body.Id}`);

    return NextResponse.json(updated);
  } catch (error: unknown) {
    console.error("Error updating gender:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}

// DELETE - Delete gender option
export async function DELETE(request: NextRequest) {
  try {
    const { response: authRes } = await requirePermission(
      request,
      "system.settings",
    );
    if (authRes) return authRes;

    const client = await clientPromise;
    const db = client.db(dbName());

    const { searchParams } = new URL(request.url);
    const genderId = searchParams.get("id");

    if (!genderId) {
      return NextResponse.json({ error: "Id is required" }, { status: 400 });
    }

    // Check if in use
    const usageCount = await db.collection("members").countDocuments({
      "personalInfo.gender": genderId,
    });

    if (usageCount > 0) {
      return NextResponse.json(
        {
          error: `Cannot delete: This gender option is used by ${usageCount} member(s)`,
          usageCount,
        },
        { status: 409 },
      );
    }

    const result = await archiveDelete(db
      .collection("config"), { Id: genderId, configType: "gender" });
    if (result.deletedCount === 0) {
      return NextResponse.json(
        { error: "Gender option not found" },
        { status: 404 },
      );
    }

    console.log(`✅ Deleted gender: ${genderId}`);

    return NextResponse.json({
      success: true,
      genderId,
      deleted: true,
    });
  } catch (error: unknown) {
    console.error("Error deleting gender:", error);
    return NextResponse.json({ error: error instanceof Error ? error.message : String(error) }, { status: 500 });
  }
}
