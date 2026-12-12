// @vitest-environment node
import { vi, describe, it, expect, beforeEach, afterEach } from "vitest";
import { mkdtemp, readFile, rm, stat } from "fs/promises";
import { tmpdir } from "os";
import path from "path";

const blob = vi.hoisted(() => ({ put: vi.fn(async (p: string) => ({ url: `https://abc123.public.blob.vercel-storage.com/${p.replace(/\.(\w+)$/, "-Xy9.$1")}` })), del: vi.fn(async () => undefined) }));
vi.mock("@vercel/blob", () => blob);

import { cleanRelPath, contentTypeFor, deleteStored, isBlobUrl, isOurUpload, isUnder, storeFile } from "@/lib/uploads/storage";

let dir: string; let cwd: string;
beforeEach(async () => {
  dir = await mkdtemp(path.join(tmpdir(), "up-"));
  cwd = process.cwd();
  vi.spyOn(process, "cwd").mockReturnValue(dir);
  delete process.env.BLOB_READ_WRITE_TOKEN;
  blob.put.mockClear(); blob.del.mockClear();
});
afterEach(async () => { vi.restoreAllMocks(); await rm(dir, { recursive: true, force: true }); void cwd; });

describe("upload storage", () => {
  it("writes to public/ when no Blob store is connected, and returns the site path", async () => {
    const url = await storeFile("uploads/players/1-a.jpg", Buffer.from("img"), "image/jpeg");
    expect(url).toBe("/uploads/players/1-a.jpg");
    expect((await readFile(path.join(dir, "public/uploads/players/1-a.jpg"))).toString()).toBe("img");
    expect(blob.put).not.toHaveBeenCalled();
  });
  it("uses Vercel Blob when it's connected, and returns its address", async () => {
    process.env.BLOB_READ_WRITE_TOKEN = "vercel_blob_rw_x";
    const url = await storeFile("uploads/players/1-a.jpg", Buffer.from("img"), "image/jpeg");
    expect(url).toMatch(/^https:\/\/abc123\.public\.blob\.vercel-storage\.com\/uploads\/players\//);
    expect(blob.put).toHaveBeenCalledWith("uploads/players/1-a.jpg", expect.any(Buffer), expect.objectContaining({ access: "public", contentType: "image/jpeg", addRandomSuffix: true }));
    await expect(stat(path.join(dir, "public"))).rejects.toThrow();
  });
  it("refuses paths that could escape the uploads folders", async () => {
    for (const bad of ["../x/y.png", "uploads/../../etc/passwd", "uploads/a b/x.png", "x", "uploads/.hidden/x.png"]) expect(cleanRelPath(bad)).toBeNull();
    expect(cleanRelPath("uploads/players/1-a.jpg")).toBe("uploads/players/1-a.jpg");
    await expect(storeFile("uploads/../../evil.txt", Buffer.from("x"), "text/plain")).rejects.toThrow();
    await expect(storeFile("justone", Buffer.from("x"), "text/plain")).rejects.toThrow();
  });
  it("recognises our own files, local or Blob, and nothing else", () => {
    expect(isOurUpload("/uploads/news/a.jpg")).toBe(true);
    expect(isOurUpload("/icons/clubs/a.png")).toBe(true);
    expect(isOurUpload("https://abc123.public.blob.vercel-storage.com/uploads/news/a-Xy9.jpg")).toBe(true);
    expect(isOurUpload("https://evil.example.com/uploads/news/a.jpg")).toBe(false);
    expect(isBlobUrl("https://evil.example.com/.public.blob.vercel-storage.com/x")).toBe(false);
    expect(isUnder("https://abc123.public.blob.vercel-storage.com/uploads/news/a.jpg", "uploads/news")).toBe(true);
    expect(isUnder("/uploads/events/a.jpg", "uploads/news")).toBe(false);
    expect(isUnder(null, "uploads/news")).toBe(false);
  });
  it("deletes local files and Blob files, and ignores addresses that aren't ours", async () => {
    await storeFile("uploads/players/1-a.jpg", Buffer.from("img"), "image/jpeg");
    expect(await deleteStored("/uploads/players/1-a.jpg")).toBe(true);
    expect(await deleteStored("/uploads/players/1-a.jpg")).toBe(false);
    expect(await deleteStored("https://abc123.public.blob.vercel-storage.com/uploads/x-Xy9.jpg")).toBe(true);
    expect(blob.del).toHaveBeenCalledTimes(1);
    expect(await deleteStored("https://evil.example.com/x.jpg")).toBe(false);
    expect(await deleteStored("/uploads/../../etc/passwd")).toBe(false);
    expect(blob.del).toHaveBeenCalledTimes(1);
  });
  it("serves only ordinary pictures and documents as themselves", () => {
    expect(contentTypeFor("image/png")).toBe("image/png");
    expect(contentTypeFor("application/pdf")).toBe("application/pdf");
    expect(contentTypeFor("text/html")).toBe("application/octet-stream");
    expect(contentTypeFor("image/svg+xml")).toBe("application/octet-stream");
    expect(contentTypeFor(undefined)).toBe("application/octet-stream");
  });
});
