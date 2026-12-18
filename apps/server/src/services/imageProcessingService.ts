import sharp from "sharp";

import {
  buildEmailImageUrl,
  generateStorageFilename,
  uploadBuffer,
} from "./storageService.js";

export type ProcessedImage = {
  url: string;
  key: string;
};

/**
 * Resizes and compresses an uploaded email image buffer to JPEG for broad mail-client compatibility
 * (Outlook does not support WebP), uploads it to storage (Tigris S3 or local fallback),
 * and resolves either a direct public CDN URL (`S3_PUBLIC_BASE_URL`) or the `/images` proxy URL.
 */
export const processEmailImage = async (
  file: Express.Multer.File,
  targetWidth = 600,
): Promise<ProcessedImage> => {
  const fileName = generateStorageFilename("email.jpg", "processed_email");

  const processedBuffer = await sharp(file.buffer)
    .resize(targetWidth, null, { withoutEnlargement: true })
    .jpeg({ quality: 80, mozjpeg: true })
    .toBuffer();

  const key = await uploadBuffer(processedBuffer, fileName, "image/jpeg");

  return {
    url: buildEmailImageUrl(key),
    key,
  };
};
