import { HeadObjectCommand, PutObjectCommand } from "@aws-sdk/client-s3";
import fs from "fs";
import os from "os";
import path from "path";
import { afterEach, describe, expect, it, vi } from "vitest";

import { migrateUploadsToS3 } from "../migrateUploadsToS3.js";

describe("migrateUploadsToS3", () => {
  const tempDirs: string[] = [];

  const makeTempDir = () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "amcoeur-migrate-test-"));
    tempDirs.push(dir);
    return dir;
  };

  afterEach(() => {
    vi.clearAllMocks();
    for (const dir of tempDirs) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    tempDirs.length = 0;
  });

  it("idempotently copies missing uploads and static logo without deleting local files", async () => {
    const uploadsDir = makeTempDir();
    const assetsDir = makeTempDir();
    const existingFile = path.join(uploadsDir, "existing.jpg");
    const newFile = path.join(uploadsDir, "new-photo.webp");
    const logoFile = path.join(assetsDir, "amcoeur_logo.jpg");

    fs.writeFileSync(existingFile, "existing-bytes");
    fs.writeFileSync(newFile, "new-bytes");
    fs.writeFileSync(logoFile, "logo-bytes");

    const mockSend = vi.fn(async (command: unknown) => {
      if (command instanceof HeadObjectCommand) {
        if (command.input.Key === "existing.jpg") {
          return {};
        }
        throw Object.assign(new Error("Not found"), { name: "NoSuchKey" });
      }
      if (command instanceof PutObjectCommand) {
        return {};
      }
      return {};
    });

    const result = await migrateUploadsToS3({
      bucket: "amcoeur-images",
      uploadsDir,
      assetsLogoPath: logoFile,
      s3Client: { send: mockSend },
    });

    expect(result).toEqual({
      uploaded: 2,
      skipped: 1,
      failed: 0,
      totalFiles: 3,
    });

    const putKeys = mockSend.mock.calls
      .map((call) => call[0])
      .filter((cmd): cmd is PutObjectCommand => cmd instanceof PutObjectCommand)
      .map((cmd) => cmd.input.Key);

    expect(putKeys.sort()).toEqual([
      "assets/amcoeur_logo.jpg",
      "new-photo.webp",
    ]);

    // Source files must never be deleted during migration
    expect(fs.existsSync(existingFile)).toBe(true);
    expect(fs.existsSync(newFile)).toBe(true);
    expect(fs.existsSync(logoFile)).toBe(true);
  });

  it("supports dryRun mode without executing PutObjectCommand", async () => {
    const uploadsDir = makeTempDir();
    const newFile = path.join(uploadsDir, "sample.png");
    fs.writeFileSync(newFile, "png-bytes");

    const mockSend = vi.fn(async (command: unknown) => {
      if (command instanceof HeadObjectCommand) {
        throw Object.assign(new Error("Not found"), { name: "NoSuchKey" });
      }
      return {};
    });

    const result = await migrateUploadsToS3({
      bucket: "amcoeur-images",
      uploadsDir,
      assetsLogoPath: path.join(uploadsDir, "missing-logo.jpg"),
      dryRun: true,
      s3Client: { send: mockSend },
    });

    expect(result).toEqual({
      uploaded: 1,
      skipped: 0,
      failed: 0,
      totalFiles: 1,
    });

    const putCommands = mockSend.mock.calls.filter(
      (call) => call[0] instanceof PutObjectCommand,
    );
    expect(putCommands).toHaveLength(0);
  });
});
