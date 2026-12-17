import fs from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getBackupStatus } from "../../src/modules/backups/backups.service";

afterEach(() => vi.restoreAllMocks());

describe("backup status", () => {
  it("reads the multiline result published by the backup service", async () => {
    vi.spyOn(fs.promises, "readFile").mockResolvedValue([
      "status=OK", "time=20261217-015409", "archive=daily/radio-20261217-015409.tar.gz",
      "bytes=29489", "weekly=false", "",
    ].join("\n"));

    await expect(getBackupStatus()).resolves.toMatchObject({
      status: "OK", archive: "daily/radio-20261217-015409.tar.gz", bytes: 29489, weekly: false,
    });
  });

  it("reads a pre-upgrade failure and preserves the error text", async () => {
    vi.spyOn(fs.promises, "readFile").mockResolvedValue('status=FAILED time=20261217-015409 error="R2 upload failed: daily/archive"\n');

    await expect(getBackupStatus()).resolves.toMatchObject({
      status: "FAILED", error: "R2 upload failed: daily/archive",
    });
  });
});
