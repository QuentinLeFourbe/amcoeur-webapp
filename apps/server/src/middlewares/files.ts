import multer from "multer";
import path from "path";

export const ALLOWED_IMAGE_MIME_TYPES = new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
]);

export const ALLOWED_IMAGE_EXTENSIONS = new Set([
  ".jpg",
  ".jpeg",
  ".png",
  ".webp",
  ".gif",
  ".avif",
]);

export const ALLOWED_CONTACT_IMPORT_EXTENSIONS = new Set([
  ".csv",
  ".xlsx",
  ".xls",
]);

export const ALLOWED_CONTACT_IMPORT_MIME_TYPES = new Set([
  "text/csv",
  "application/csv",
  "text/plain",
  "application/vnd.ms-excel",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
  "application/octet-stream",
]);

/**
 * Custom error raised when an uploaded file fails MIME/extension allowlist validation.
 */
export class FileUploadValidationError extends Error {
  public readonly statusCode = 400;

  constructor(message: string) {
    super(message);
    this.name = "FileUploadValidationError";
  }
}

export const isAllowedImageFile = (
  originalname: string,
  mimetype: string,
): boolean => {
  const ext = path.extname(originalname).toLowerCase();
  const normalizedMime = mimetype.toLowerCase().trim();
  return (
    ALLOWED_IMAGE_EXTENSIONS.has(ext) &&
    ALLOWED_IMAGE_MIME_TYPES.has(normalizedMime)
  );
};

export const isAllowedContactImportFile = (
  originalname: string,
  mimetype: string,
): boolean => {
  const ext = path.extname(originalname).toLowerCase();
  const normalizedMime = mimetype.toLowerCase().trim();
  return (
    ALLOWED_CONTACT_IMPORT_EXTENSIONS.has(ext) &&
    ALLOWED_CONTACT_IMPORT_MIME_TYPES.has(normalizedMime)
  );
};

// Store uploaded files in memory so the Express server stays stateless across multi-machine deployments
const storage = multer.memoryStorage();

const uploadLimits = {
  fileSize: 50 * 1024 * 1024, // 50MB max
  fieldSize: 50 * 1024 * 1024, // 50MB
};

const imageFileFilter: multer.Options["fileFilter"] = (_req, file, cb) => {
  if (isAllowedImageFile(file.originalname, file.mimetype)) {
    cb(null, true);
    return;
  }
  cb(
    new FileUploadValidationError(
      `Type de fichier non autorisé (${file.mimetype || "inconnu"}). Formats acceptés : JPG, PNG, WebP, GIF, AVIF.`,
    ),
  );
};

const contactImportFileFilter: multer.Options["fileFilter"] = (
  _req,
  file,
  cb,
) => {
  if (isAllowedContactImportFile(file.originalname, file.mimetype)) {
    cb(null, true);
    return;
  }
  cb(
    new FileUploadValidationError(
      `Type de fichier non autorisé (${file.mimetype || "inconnu"}). Formats acceptés : CSV, XLS, XLSX.`,
    ),
  );
};

/**
 * Default Multer upload middleware enforcing an image MIME and extension allowlist.
 */
const upload = multer({
  storage,
  limits: uploadLimits,
  fileFilter: imageFileFilter,
});

/**
 * Multer upload middleware for CSV/Excel contact imports.
 */
export const contactImportUpload = multer({
  storage,
  limits: uploadLimits,
  fileFilter: contactImportFileFilter,
});

export default upload;
