/* eslint-disable @typescript-eslint/no-explicit-any -- a loose in-memory stand-in for the Mongo driver */
// A small in-memory Mongo double: enough of find/findOne/insertOne/updateOne/deleteOne/deleteMany for the
// account and sign-in code. Supports equality, $in, $ne, $gt, $exists, $regex/$options and $or on dotted paths.

type Doc = Record<string, any>;
const get = (d: any, path: string) => path.split(".").reduce((o: any, p) => (o == null ? undefined : o[p]), d);
const same = (a: any, b: any) => (a instanceof Date || b instanceof Date ? new Date(a).getTime() === new Date(b).getTime() : String(a) === String(b));

function cond(d: Doc, k: string, v: any): boolean {
  if (k === "$or") return (v as Doc[]).some((q) => matches(d, q));
  if (k === "$and") return (v as Doc[]).every((q) => matches(d, q));
  const got = get(d, k);
  if (v && typeof v === "object" && !(v instanceof Date) && !Array.isArray(v) && Object.keys(v).some((x) => x.startsWith("$"))) {
    return Object.entries(v).every(([op, arg]: [string, any]) => {
      if (op === "$in") return (arg as any[]).some((x) => same(x, got));
      if (op === "$ne") return !same(got, arg);
      if (op === "$gt") return got != null && new Date(got).getTime() > new Date(arg).getTime();
      if (op === "$exists") return (got !== undefined) === !!arg;
      if (op === "$regex") return new RegExp(arg, v.$options ?? "").test(String(got ?? ""));
      if (op === "$options") return true;
      return true;
    });
  }
  return got !== undefined && same(got, v);
}
export const matches = (d: Doc, q: Doc = {}) => Object.entries(q).every(([k, v]) => cond(d, k, v));

function setPath(d: any, path: string, val: any) {
  const parts = path.split(".");
  let o = d;
  for (const p of parts.slice(0, -1)) o = o[p] ??= {};
  o[parts[parts.length - 1]] = val;
}

export function fakeMongo(data: Record<string, Doc[]>) {
  const collection = (name: string) => {
    const rows = (data[name] ??= []);
    return {
      findOne: async (q: Doc) => rows.find((r) => matches(r, q)) ?? null,
      find: (q: Doc) => {
        const out = rows.filter((r) => matches(r, q));
        return { toArray: async () => out, limit: () => ({ toArray: async () => out }), sort: () => ({ limit: () => ({ toArray: async () => out }) }) };
      },
      insertOne: async (d: Doc) => { rows.push({ _id: `id-${Math.random().toString(36).slice(2)}`, ...d }); },
      updateOne: async (q: Doc, u: Doc, opts: Doc = {}) => {
        let r = rows.find((x) => matches(x, q));
        if (!r && opts.upsert) { r = { ...Object.fromEntries(Object.entries(q).filter(([k]) => !k.startsWith("$"))) }; rows.push(r); }
        if (!r) return;
        for (const [k, v] of Object.entries(u.$set ?? {})) setPath(r, k, v);
        for (const [k, v] of Object.entries(u.$inc ?? {})) setPath(r, k, (Number(get(r, k)) || 0) + (v as number));
        for (const k of Object.keys(u.$unset ?? {})) delete r[k];
      },
      deleteOne: async (q: Doc) => { const i = rows.findIndex((r) => matches(r, q)); if (i >= 0) rows.splice(i, 1); },
      deleteMany: async (q: Doc) => { for (let i = rows.length - 1; i >= 0; i--) if (matches(rows[i], q)) rows.splice(i, 1); },
      createIndex: async () => "ok",
    };
  };
  return { collection } as any;
}
