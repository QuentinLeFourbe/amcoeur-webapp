import sharp from "sharp";

import { generateStorageFilename, uploadBuffer } from "./storageService.js";

export type ProcessedImage = {
  url: string;
  key: string;
};

/**
 * Redimensionne et compresse une image pour l'emailing, puis l'envoie vers le stockage (S3/Tigris ou local).
 * On utilise le format JPEG pour une compatibilité maximale (Outlook ne supporte pas le WebP).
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

  const baseUrl = process.env.API_URL || "https://api.amcoeur.org";
  return {
    url: `${baseUrl}/images/${key}`,
    key,
  };
};
