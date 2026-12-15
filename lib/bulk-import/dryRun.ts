// lib/bulk-import/dryRun.ts — a "check only" view of the database for the import preview.
// Reads pass straight through, so each row is looked up and judged exactly as in a real import (new, update, skip, error).
// Every write is swallowed, so nothing is saved. An update says whether a record matched by really asking.

import { ObjectId, type Db } from "mongodb";

const WRITES = new Set([
  "insertOne", "insertMany", "updateOne", "updateMany", "replaceOne", "deleteOne", "deleteMany",
  "bulkWrite", "findOneAndUpdate", "findOneAndReplace", "findOneAndDelete", "createIndex", "createIndexes", "drop", "dropIndex",
]);

type Coll = { countDocuments: (f: unknown, o?: unknown) => Promise<number> };

async function fake(coll: Coll, op: string, args: unknown[]): Promise<unknown> {
  switch (op) {
    case "insertOne": return { acknowledged: true, insertedId: new ObjectId() };
    case "insertMany": return { acknowledged: true, insertedCount: Array.isArray(args[0]) ? args[0].length : 0, insertedIds: {} };
    case "updateOne":
    case "updateMany":
    case "replaceOne": {
      const matched = await coll.countDocuments(args[0] ?? {}, { limit: 1 });
      const upsert = !!(args[2] as { upsert?: boolean } | undefined)?.upsert;
      return { acknowledged: true, matchedCount: matched, modifiedCount: matched, upsertedCount: !matched && upsert ? 1 : 0, upsertedId: null };
    }
    case "deleteOne":
    case "deleteMany": return { acknowledged: true, deletedCount: 0 };
    case "findOneAndUpdate":
    case "findOneAndReplace":
    case "findOneAndDelete": return null;
    default: return { acknowledged: true };
  }
}

/** The same database, but every write does nothing. */
export function dryRunDb(db: Db): Db {
  return new Proxy(db, {
    get(target, prop, receiver) {
      if (prop !== "collection") return Reflect.get(target, prop, receiver);
      return (name: string, ...rest: unknown[]) => {
        const real = (target.collection as (n: string, ...r: unknown[]) => unknown)(name, ...rest) as object;
        return new Proxy(real, {
          get(c, p) {
            const v = Reflect.get(c, p, c);
            if (typeof p === "string" && WRITES.has(p)) return (...args: unknown[]) => fake(c as unknown as Coll, p, args);
            return typeof v === "function" ? v.bind(c) : v;
          },
        });
      };
    },
  }) as Db;
}
