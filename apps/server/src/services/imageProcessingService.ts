import sharp from "sharp";

import {
  buildEmailImageUrl,
  generateStorageFilename,
  uploadBuffer,
} from "./storageService.js";

export const DEFAULT_EMAIL_IMAGE_TARGET_WIDTH = 1200;

export type ProcessedImage = {
  url: string;
  key: string;
};

/**
 * Normalizes and compresses an uploaded email image buffer to JPEG for broad mail-client
 * compatibility (Outlook does not support WebP), uploads it to storage (Tigris S3 or local fallback),
 * and resolves either a direct public CDN URL (`S3_PUBLIC_BASE_URL`) or the `/images` proxy URL.
 *
 * Applies:
 * - `.rotate()` to auto-orient smartphone photos with EXIF orientation tags before stripping metadata
 * - 2x HiDPI target width (`1200px` default for full-width posters, scaled by layout columns)
 * - `.flatten({ background: "#ffffff" })` so transparent PNGs composite cleanly on white
 */
export const processEmailImage = async (
  file: Express.Multer.File,
  targetWidth = DEFAULT_EMAIL_IMAGE_TARGET_WIDTH,
): Promise<ProcessedImage> => {
  const fileName = generateStorageFilename("email.jpg", "processed_email");

  const processedBuffer = await sharp(file.buffer)
    .rotate()
    .resize(targetWidth, null, { withoutEnlargement: true })
    .flatten({ background: "#ffffff" })
    .jpeg({ quality: 82, mozjpeg: true })
    .toBuffer();

  const key = await uploadBuffer(processedBuffer, fileName, "image/jpeg");

  return {
    url: buildEmailImageUrl(key),
    key,
  };
};
