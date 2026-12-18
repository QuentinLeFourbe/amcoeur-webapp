import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  DEFAULT_EMAIL_IMAGE_TARGET_WIDTH,
  processEmailImage,
} from "../imageProcessingService.js";
import * as storageService from "../storageService.js";

const sharpMocks = vi.hoisted(() => {
  const callOrder: string[] = [];
  const toBuffer = vi.fn().mockImplementation(async () => {
    callOrder.push("toBuffer");
    return Buffer.from("jpeg-bytes");
  });
  const jpeg = vi.fn(() => {
    callOrder.push("jpeg");
    return { toBuffer };
  });
  const flatten = vi.fn(() => {
    callOrder.push("flatten");
    return { jpeg };
  });
  const resize = vi.fn(() => {
    callOrder.push("resize");
    return { flatten };
  });
  const rotate = vi.fn(() => {
    callOrder.push("rotate");
    return { resize };
  });
  const sharpFactory = vi.fn(() => ({ rotate }));

  return {
    callOrder,
    sharpFactory,
    rotate,
    resize,
    flatten,
    jpeg,
    toBuffer,
  };
});

vi.mock("sharp", () => ({
  default: sharpMocks.sharpFactory,
}));

describe("imageProcessingService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    sharpMocks.callOrder.length = 0;
    vi.unstubAllEnvs();
    storageService.resetStorageClientCache();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("auto-orients EXIF, resizes to 2x 1200px default width, flattens transparent PNGs on white, and uploads to CDN", async () => {
    vi.stubEnv("S3_PUBLIC_BASE_URL", "https://amcoeur-images.t3.tigrisfiles.io");
    const uploadSpy = vi
      .spyOn(storageService, "uploadBuffer")
      .mockResolvedValueOnce("processed_email_123.jpg");

    const file = {
      originalname: "poster.png",
      buffer: Buffer.from("raw-png"),
      mimetype: "image/png",
    } as Express.Multer.File;

    const result = await processEmailImage(file);

    expect(sharpMocks.sharpFactory).toHaveBeenCalledWith(file.buffer);
    expect(sharpMocks.callOrder).toEqual([
      "rotate",
      "resize",
      "flatten",
      "jpeg",
      "toBuffer",
    ]);
    expect(sharpMocks.rotate).toHaveBeenCalledWith();
    expect(sharpMocks.resize).toHaveBeenCalledWith(
      DEFAULT_EMAIL_IMAGE_TARGET_WIDTH,
      null,
      { withoutEnlargement: true },
    );
    expect(sharpMocks.flatten).toHaveBeenCalledWith({ background: "#ffffff" });
    expect(sharpMocks.jpeg).toHaveBeenCalledWith({
      quality: 82,
      mozjpeg: true,
    });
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

  it("passes custom column targetWidth and falls back to API_URL /images proxy when S3_PUBLIC_BASE_URL is unset", async () => {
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

    expect(sharpMocks.resize).toHaveBeenCalledWith(600, null, {
      withoutEnlargement: true,
    });
    expect(result).toEqual({
      url: "https://api.amcoeur.org/images/processed_email_456.jpg",
      key: "processed_email_456.jpg",
    });
  });
});
