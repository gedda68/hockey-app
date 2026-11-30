// lib/evidence/files.ts
// Private evidence files (certificates, letters): checked by their real type and size, stored in the database
// (never the public uploads folder) and opened only through logged viewer routes.

import { Binary } from "mongodb";
import { ALLOWED_MIME, MAX_FILE_BYTES, MAX_FILES, sniffMime } from "@/lib/exemptions/rules";

type Doc = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export interface PreparedEvidence { meta: Doc[]; blobs: Doc[] }

/** `owner` is stamped on every stored file (e.g. { exemptionId } or { credentialId }). */
export async function prepareEvidence(files: File[], owner: Doc, uploadedBy: string, now = new Date()): Promise<PreparedEvidence | { error: string }> {
  if (files.length > MAX_FILES) return { error: `At most ${MAX_FILES} files` };
  const meta: Doc[] = [];
  const blobs: Doc[] = [];
  for (const f of files) {
    if (f.size > MAX_FILE_BYTES) return { error: `${f.name} is over ${MAX_FILE_BYTES / 1048576} MB` };
    const bytes = new Uint8Array(await f.arrayBuffer());
    const mime = sniffMime(bytes);
    if (!mime || !(ALLOWED_MIME as readonly string[]).includes(mime)) return { error: `${f.name} must be a JPEG, PNG, WebP or PDF` };
    const evidenceId = `ev-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const name = f.name.replace(/[^\w.\- ]+/g, "_").slice(0, 80);
    meta.push({ evidenceId, name, mime, size: bytes.length, uploadedAt: now.toISOString() });
    blobs.push({ evidenceId, ...owner, name, mime, size: bytes.length, data: new Binary(Buffer.from(bytes)), uploadedBy, uploadedAt: now.toISOString(), views: [] });
  }
  return { meta, blobs };
}

export const isPrepared = (r: PreparedEvidence | { error: string }): r is PreparedEvidence => !("error" in r);
