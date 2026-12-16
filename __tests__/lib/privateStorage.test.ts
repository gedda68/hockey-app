import { describe, it, expect, afterAll } from "vitest";
import { rm } from "node:fs/promises";
import path from "node:path";
import { storePrivate, readPrivate, deleteStored, privateKey, isPrivateRef, isOurUpload, PRIVATE_PREFIX } from "@/lib/uploads/storage";

const JPEG = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4, 5, 6, 7, 8, 9]);

describe("private storage", () => {
  afterAll(() => rm(path.join(process.cwd(), "private-uploads", "members-test"), { recursive: true, force: true }));

  it("stores outside public/ and reads back", async () => {
    delete process.env.BLOB_READ_WRITE_TOKEN;
    const ref = await storePrivate("members-test/a.jpg", JPEG, "image/jpeg");
    expect(ref).toBe(`${PRIVATE_PREFIX}members-test/a.jpg`);
    expect(isPrivateRef(ref)).toBe(true);
    expect(isOurUpload(ref)).toBe(true);
    const got = await readPrivate(ref);
    expect(Buffer.from(got!.data).equals(JPEG)).toBe(true);
    expect(await deleteStored(ref)).toBe(true);
    expect(await readPrivate(ref)).toBeNull();
  });
  it("refuses paths that climb out", () => {
    expect(privateKey(`${PRIVATE_PREFIX}../secrets.txt`)).toBeNull();
    expect(privateKey(`${PRIVATE_PREFIX}a/../../b.jpg`)).toBeNull();
    expect(privateKey("/uploads/players/a.jpg")).toBeNull();
    expect(privateKey(`${PRIVATE_PREFIX}onlyone`)).toBeNull();
  });
});
