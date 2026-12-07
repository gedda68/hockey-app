// /api/admin/training/outbox  GET  the messages a training site would have sent (newest first). Not found anywhere else.
import { areaGuard } from "@/lib/access/enforce";
import { NextResponse } from "next/server";
import clientPromise from "@/lib/mongodb";
import { dbName, isTrainingMode } from "@/lib/dbName";
import { getSession } from "@/lib/auth/session";
import { auditedRoute } from "@/lib/audit/auditedRoute";
import { TRAINING_OUTBOX } from "@/lib/training/outbox";

export async function GET() {
  if (!isTrainingMode()) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const db = (await clientPromise).db(dbName());
  const rows = await db.collection(TRAINING_OUTBOX).find({}).sort({ at: -1 }).limit(200).toArray();
  return NextResponse.json({ messages: rows.map(({ _id, ...m }) => { void _id; return m; }) });
}

async function DELETE_handler() {
  const areaDenied = await areaGuard("training", "DELETE");
  if (areaDenied) return areaDenied;

  if (!isTrainingMode()) return NextResponse.json({ error: "Not found" }, { status: 404 });
  const session = await getSession();
  if (!session) return NextResponse.json({ error: "Authentication required" }, { status: 401 });
  const db = (await clientPromise).db(dbName());
  await db.collection(TRAINING_OUTBOX).deleteMany({});
  return NextResponse.json({ ok: true });
}

export const DELETE = auditedRoute(DELETE_handler);
