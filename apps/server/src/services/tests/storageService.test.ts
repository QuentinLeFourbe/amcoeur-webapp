import {
  DeleteObjectCommand,
  GetObjectCommand,
  PutObjectCommand,
} from "@aws-sdk/client-s3";
import fs from "fs";
import { Readable } from "stream";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  deleteStoredImage,
  getStoredImage,
  guessContentType,
  resetStorageClientCache,
  sanitizeStorageKey,
  uploadBuffer,
} from "../storageService.js";

const { mockSend } = vi.hoisted(() => ({
  mockSend: vi.fn(),
}));

vi.mock("@aws-sdk/client-s3", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@aws-sdk/client-s3")>();
  return {
    ...actual,
    S3Client: vi.fn(function S3ClientMock() {
      return { send: mockSend };
    }),
  };
});

describe("storageService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    resetStorageClientCache();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("sanitizeStorageKey", () => {
    it("extracts basename from API image URLs and strips query strings", () => {
      expect(sanitizeStorageKey("/api/images/photo-123.webp?v=2")).toBe(
        "photo-123.webp",
      );
      expect(
        sanitizeStorageKey("https://api.amcoeur.org/images/email_1.jpg"),
      ).toBe("email_1.jpg");
    });

    it("rejects path traversal and empty keys", () => {
      expect(() => sanitizeStorageKey("")).toThrow(/Invalid storage key/);
      expect(() => sanitizeStorageKey("..")).toThrow(/Invalid storage key/);
      expect(() => sanitizeStorageKey("foo..bar")).toThrow(/Invalid storage key/);
      expect(() => sanitizeStorageKey("a\\b.jpg")).toThrow(/Invalid storage key/);
    });
  });

  describe("guessContentType", () => {
    it("maps common image extensions", () => {
      expect(guessContentType("cat.webp")).toBe("image/webp");
      expect(guessContentType("dog.JPEG")).toBe("image/jpeg");
      expect(guessContentType("logo.png")).toBe("image/png");
      expect(guessContentType("unknown.bin")).toBe("application/octet-stream");
    });
  });

  describe("S3 / Tigris mode (BUCKET_NAME set)", () => {
    beforeEach(() => {
      vi.stubEnv("BUCKET_NAME", "amcoeur-images");
      vi.stubEnv("AWS_ENDPOINT_URL_S3", "https://fly.storage.tigris.dev");
      vi.stubEnv("AWS_REGION", "auto");
    });

    it("uploads a buffer to S3 with ContentType and immutable CacheControl", async () => {
      mockSend.mockResolvedValueOnce({});
      const buf = Buffer.from("fake-image-bytes");

      const key = await uploadBuffer(buf, "cat-1.webp", "image/webp");

      expect(key).toBe("cat-1.webp");
      expect(mockSend).toHaveBeenCalledTimes(1);
      const command = mockSend.mock.calls[0]?.[0];
      expect(command).toBeInstanceOf(PutObjectCommand);
      expect(command.input).toEqual({
        Bucket: "amcoeur-images",
        Key: "cat-1.webp",
        Body: buf,
        ContentType: "image/webp",
        CacheControl: "public, max-age=31536000, immutable",
      });
    });

    it("streams an object from S3 on getStoredImage", async () => {
      const stream = Readable.from([Buffer.from("hello")]);
      mockSend.mockResolvedValueOnce({
        Body: stream,
        ContentType: "image/jpeg",
        ContentLength: 5,
        ETag: '"abc123"',
      });

      const result = await getStoredImage("dog.jpg");

      expect(mockSend.mock.calls[0]?.[0]).toBeInstanceOf(GetObjectCommand);
      expect(result).toEqual({
        body: stream,
        contentType: "image/jpeg",
        contentLength: 5,
        etag: '"abc123"',
      });
    });

    it("returns null when S3 returns NoSuchKey and no local file exists", async () => {
      const notFoundError = Object.assign(new Error("Not found"), {
        name: "NoSuchKey",
      });
      mockSend.mockRejectedValueOnce(notFoundError);
      const existsSpy = vi.spyOn(fs, "existsSync").mockReturnValueOnce(false);

      const result = await getStoredImage("missing.jpg");

      expect(result).toBeNull();
      existsSpy.mockRestore();
    });

    it("deletes an object from S3 on deleteStoredImage", async () => {
      mockSend.mockResolvedValueOnce({});
      const existsSpy = vi.spyOn(fs, "existsSync").mockReturnValueOnce(false);

      await deleteStoredImage("/api/images/old.png");

      const command = mockSend.mock.calls[0]?.[0];
      expect(command).toBeInstanceOf(DeleteObjectCommand);
      expect(command.input).toEqual({
        Bucket: "amcoeur-images",
        Key: "old.png",
      });
      existsSpy.mockRestore();
    });
  });
});
