import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { processEmailImage } from "../imageProcessingService.js";
import * as storageService from "../storageService.js";

vi.mock("sharp", () => {
  const toBuffer = vi.fn().mockResolvedValue(Buffer.from("jpeg-bytes"));
  const jpeg = vi.fn(() => ({ toBuffer }));
  const resize = vi.fn(() => ({ jpeg }));
  return {
    default: vi.fn(() => ({ resize })),
  };
});

describe("imageProcessingService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    storageService.resetStorageClientCache();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("returns direct public CDN URL when S3_PUBLIC_BASE_URL is configured", async () => {
    vi.stubEnv("S3_PUBLIC_BASE_URL", "https://amcoeur-images.t3.tigrisfiles.io");
    const uploadSpy = vi
      .spyOn(storageService, "uploadBuffer")
      .mockResolvedValueOnce("processed_email_123.jpg");

    const file = {
      originalname: "photo.png",
      buffer: Buffer.from("raw-png"),
      mimetype: "image/png",
    } as Express.Multer.File;

    const result = await processEmailImage(file, 300);

    expect(uploadSpy).toHaveBeenCalledWith(
      Buffer.from("jpeg-bytes"),
      expect.stringMatching(/^processed_email_.*\.jpg$/),
      "image/jpeg",
    );
    expect(result).toEqual({
      url: "https://amcoeur-images.t3.tigrisfiles.io/processed_email_123.jpg",
      key: "processed_email_123.jpg",
    });
  });

  it("falls back to API_URL /images proxy when S3_PUBLIC_BASE_URL is unset", async () => {
    vi.stubEnv("S3_PUBLIC_BASE_URL", "");
    vi.stubEnv("API_URL", "https://api.amcoeur.org");
    vi.spyOn(storageService, "uploadBuffer").mockResolvedValueOnce(
      "processed_email_456.jpg",
    );

    const file = {
      originalname: "photo.jpg",
      buffer: Buffer.from("raw-jpg"),
      mimetype: "image/jpeg",
    } as Express.Multer.File;

    const result = await processEmailImage(file, 600);

    expect(result).toEqual({
      url: "https://api.amcoeur.org/images/processed_email_456.jpg",
      key: "processed_email_456.jpg",
    });
  });
});
