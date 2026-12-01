// A tiny in-memory stand-in for a Mongo Db: equality, $in, $exists:false, $or, dotted paths through arrays,
// find/count/deleteMany/updateMany with $set and $unset. Enough to test code that reads and rewrites documents.
/* eslint-disable @typescript-eslint/no-explicit-any */
type Doc = Record<string, any>;

function valuesAt(doc: any, path: string[]): any[] {
  if (!path.length) return Array.isArray(doc) ? doc : [doc];
  if (Array.isArray(doc)) return doc.flatMap((d) => valuesAt(d, path));
  if (doc == null || typeof doc !== "object") return [];
  return valuesAt(doc[path[0]], path.slice(1));
}

function matches(doc: Doc, f: Doc): boolean {
  return Object.entries(f).every(([k, cond]) => {
    if (k === "$or") return (cond as Doc[]).some((c) => matches(doc, c));
    const vals = valuesAt(doc, k.split("."));
    if (cond && typeof cond === "object" && !Array.isArray(cond)) {
      if ("$in" in cond) return vals.some((v) => (cond.$in as any[]).includes(v));
      if ("$nin" in cond) return !vals.some((v) => (cond.$nin as any[]).includes(v));
      if ("$elemMatch" in cond) return vals.some((v) => v && typeof v === "object" && matches(v as Doc, cond.$elemMatch));
      if ("$exists" in cond) return cond.$exists ? vals.some((v) => v !== undefined) : !vals.some((v) => v !== undefined);
      if ("$ne" in cond) return !vals.some((v) => v === cond.$ne);
      if ("$lt" in cond || "$lte" in cond || "$gt" in cond || "$gte" in cond) {
        return vals.some((v) => v != null && ("$lt" in cond ? v < cond.$lt : true) && ("$lte" in cond ? v <= cond.$lte : true) && ("$gt" in cond ? v > cond.$gt : true) && ("$gte" in cond ? v >= cond.$gte : true));
      }
    }
    return vals.some((v) => v === cond);
  });
}

function setPath(doc: Doc, path: string, value: any) {
  const ks = path.split(".");
  let cur = doc;
  for (const k of ks.slice(0, -1)) { if (typeof cur[k] !== "object" || cur[k] === null) cur[k] = {}; cur = cur[k]; }
  cur[ks[ks.length - 1]] = value;
}
function unsetPath(doc: Doc, path: string) {
  const ks = path.split(".");
  let cur: any = doc;
  for (const k of ks.slice(0, -1)) { cur = cur?.[k]; if (!cur) return; }
  delete cur[ks[ks.length - 1]];
}

export function fakeDb(data: Record<string, Doc[]>) {
  const col = (name: string) => {
    const rows = (data[name] ??= []);
    return {
      find: (f: Doc = {}) => { let out = rows.filter((d) => matches(d, f)); const c: any = { project: () => c, sort: () => c, limit: (n: number) => { out = out.slice(0, n); return c; }, toArray: async () => out.map((d) => structuredClone(d)) }; return c; },
      findOne: async (f: Doc) => { const d = rows.find((x) => matches(x, f)); return d ? structuredClone(d) : null; },
      countDocuments: async (f: Doc = {}) => rows.filter((d) => matches(d, f)).length,
      insertOne: async (d: Doc) => { rows.push(structuredClone(d)); return { insertedId: rows.length }; },
      insertMany: async (ds: Doc[]) => { for (const d of ds) rows.push(structuredClone(d)); return { insertedCount: ds.length }; },
      deleteMany: async (f: Doc) => { const keep = rows.filter((d) => !matches(d, f)); const n = rows.length - keep.length; rows.splice(0, rows.length, ...keep); return { deletedCount: n }; },
      updateMany: async (f: Doc, u: Doc) => { let n = 0; for (const d of rows) if (matches(d, f)) { for (const [k, v] of Object.entries(u.$set ?? {})) setPath(d, k, v); for (const k of Object.keys(u.$unset ?? {})) unsetPath(d, k); n++; } return { modifiedCount: n, matchedCount: n }; },
      deleteOne: async (f: Doc) => { const i = rows.findIndex((x) => matches(x, f)); if (i >= 0) rows.splice(i, 1); return { deletedCount: i >= 0 ? 1 : 0 }; },
      updateOne: async (f: Doc, u: Doc, opts?: { upsert?: boolean }) => { const d = rows.find((x) => matches(x, f)); if (!d) { if (opts?.upsert) { const n: Doc = {}; for (const [k, v] of Object.entries(f)) if (v === null || typeof v !== "object") n[k] = v; for (const [k, v] of Object.entries(u.$set ?? {})) setPath(n, k, v); rows.push(n); return { modifiedCount: 0, matchedCount: 0, upsertedCount: 1 }; } return { modifiedCount: 0, matchedCount: 0 }; } for (const [k, v] of Object.entries(u.$push ?? {})) (d[k] ??= []).push(v); for (const [k, v] of Object.entries(u.$inc ?? {})) setPath(d, k, (Number(d[k]) || 0) + (v as number)); for (const [k, v] of Object.entries(u.$set ?? {})) setPath(d, k, v); for (const k of Object.keys(u.$unset ?? {})) unsetPath(d, k); return { modifiedCount: 1, matchedCount: 1 }; },
    };
  };
  return { db: { collection: col, listCollections: () => ({ toArray: async () => Object.keys(data).map((name) => ({ name })) }) } as any, data };
}
