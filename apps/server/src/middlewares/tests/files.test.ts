import { describe, expect, it } from "vitest";

import {
  FileUploadValidationError,
  isAllowedContactImportFile,
  isAllowedImageFile,
} from "../files.js";

describe("files middleware allowlists", () => {
  describe("isAllowedImageFile", () => {
    it("accepts valid raster image extensions and matching MIME types", () => {
      expect(isAllowedImageFile("photo.jpg", "image/jpeg")).toBe(true);
      expect(isAllowedImageFile("photo.JPEG", "image/jpeg")).toBe(true);
      expect(isAllowedImageFile("banner.png", "image/png")).toBe(true);
      expect(isAllowedImageFile("cat.webp", "image/webp")).toBe(true);
      expect(isAllowedImageFile("anim.gif", "image/gif")).toBe(true);
      expect(isAllowedImageFile("modern.avif", "image/avif")).toBe(true);
    });

    it("rejects disallowed types, SVGs, executables, and extension/MIME mismatches", () => {
      expect(isAllowedImageFile("vector.svg", "image/svg+xml")).toBe(false);
      expect(isAllowedImageFile("doc.pdf", "application/pdf")).toBe(false);
      expect(isAllowedImageFile("payload.html", "text/html")).toBe(false);
      expect(isAllowedImageFile("script.js", "application/javascript")).toBe(
        false,
      );
      expect(isAllowedImageFile("fake.jpg", "text/plain")).toBe(false);
      expect(isAllowedImageFile("fake.exe", "image/png")).toBe(false);
    });
  });

  describe("isAllowedContactImportFile", () => {
    it("accepts CSV and Excel spreadsheet files", () => {
      expect(isAllowedContactImportFile("contacts.csv", "text/csv")).toBe(true);
      expect(
        isAllowedContactImportFile("contacts.csv", "application/vnd.ms-excel"),
      ).toBe(true);
      expect(
        isAllowedContactImportFile(
          "contacts.xlsx",
          "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        ),
      ).toBe(true);
      expect(
        isAllowedContactImportFile("contacts.xls", "application/vnd.ms-excel"),
      ).toBe(true);
    });

    it("rejects non-spreadsheet uploads", () => {
      expect(isAllowedContactImportFile("photo.jpg", "image/jpeg")).toBe(false);
      expect(isAllowedContactImportFile("script.sh", "text/plain")).toBe(false);
    });
  });

  it("sets statusCode 400 on FileUploadValidationError", () => {
    const err = new FileUploadValidationError("Invalid type");
    expect(err.statusCode).toBe(400);
    expect(err.name).toBe("FileUploadValidationError");
  });
});
