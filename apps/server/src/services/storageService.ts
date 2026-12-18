import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import crypto from "crypto";
import fs from "fs";
import path, { dirname } from "path";
import type { Readable } from "stream";
import { fileURLToPath } from "url";

const __dirname = dirname(fileURLToPath(import.meta.url));

const MIME_BY_EXTENSION: Record<string, string> = {
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".png": "image/png",
  ".webp": "image/webp",
  ".gif": "image/gif",
  ".svg": "image/svg+xml",
  ".avif": "image/avif",
  ".ico": "image/x-icon",
};

const CACHE_CONTROL_IMMUTABLE = "public, max-age=31536000, immutable";
const DEFAULT_API_URL = "https://api.amcoeur.org";

let cachedS3Client: S3Client | undefined;
const uploadedPublicAssets = new Set<string>();

/**
 * Error raised when a requested storage key fails path-traversal validation.
 */
export class InvalidStorageKeyError extends Error {
  public readonly statusCode = 400;

  constructor(message: string) {
    super(message);
    this.name = "InvalidStorageKeyError";
  }
}

export const getLocalUploadsDir = (): string =>
  process.env.FLY_APP_NAME
    ? "/app/apps/server/uploads"
    : path.join(__dirname, "..", "..", "uploads");

export const isS3StorageEnabled = (): boolean =>
  Boolean(process.env.BUCKET_NAME);

export const resetStorageClientCache = (): void => {
  cachedS3Client = undefined;
  uploadedPublicAssets.clear();
};

const getS3Client = (): S3Client => {
  if (!cachedS3Client) {
    cachedS3Client = new S3Client({
      region: process.env.AWS_REGION || "auto",
      endpoint: process.env.AWS_ENDPOINT_URL_S3,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
    });
  }
  return cachedS3Client;
};

export const guessContentType = (filename: string): string => {
  const ext = path.extname(filename).toLowerCase();
  return MIME_BY_EXTENSION[ext] || "application/octet-stream";
};

/**
 * Extracts a safe flat filename/key from either a filename or a URL (e.g. `/api/images/foo.jpg`).
 * Rejects path traversal attempts.
 */
export const sanitizeStorageKey = (filenameOrUrl: string): string => {
  const withoutQuery = filenameOrUrl.split("?")[0] || "";
  const candidate = withoutQuery.split("/").pop() || "";
  if (
    !candidate ||
    candidate === "." ||
    candidate === ".." ||
    candidate.includes("..") ||
    candidate.includes("\\") ||
    candidate.includes("/")
  ) {
    throw new InvalidStorageKeyError(`Invalid storage key: ${filenameOrUrl}`);
  }
  return candidate;
};

export const generateStorageFilename = (
  originalName: string,
  prefix?: string,
): string => {
  const ext = path.extname(originalName).toLowerCase();
  const safeExt = /^\.[a-z0-9]{1,10}$/.test(ext) ? ext : "";
  const base = `${Date.now()}-${crypto.randomUUID()}${safeExt}`;
  return prefix ? `${prefix}_${base}` : base;
};

/**
 * Returns the configured public CDN base URL for Tigris S3 objects (without trailing slash),
 * or null when unset.
 */
export const getPublicImageBaseUrl = (): string | null => {
  const raw = process.env.S3_PUBLIC_BASE_URL?.trim();
  if (!raw) {
    return null;
  }
  return raw.replace(/\/+$/, "");
};

/**
 * Resolves the public URL for a stored email image.
 * Uses `S3_PUBLIC_BASE_URL` when set so email clients fetch directly from CDN without waking Fly.io,
 * otherwise falls back to the Express `/images/:key` proxy route.
 */
export const buildEmailImageUrl = (key: string): string => {
  const safeKey = sanitizeStorageKey(key);
  const publicBaseUrl = getPublicImageBaseUrl();
  if (publicBaseUrl) {
    return `${publicBaseUrl}/${safeKey}`;
  }
  const apiUrl = (process.env.API_URL || DEFAULT_API_URL).replace(/\/+$/, "");
  return `${apiUrl}/images/${safeKey}`;
};

/**
 * Resolves the base URL passed to `@amcoeur/email-builder` so the shared layout logo
 * (`${baseUrl}/assets/amcoeur_logo.jpg`) is fetched via public CDN when `S3_PUBLIC_BASE_URL` is set.
 */
export const buildEmailAssetBaseUrl = (): string => {
  const publicBaseUrl = getPublicImageBaseUrl();
  if (publicBaseUrl) {
    return publicBaseUrl;
  }
  return (process.env.API_URL || DEFAULT_API_URL).replace(/\/+$/, "");
};

const validatePublicAssetKey = (objectKey: string): string => {
  const normalized = objectKey.replace(/^\/+/, "");
  if (
    !normalized.startsWith("assets/") ||
    normalized.includes("..") ||
    normalized.includes("\\")
  ) {
    throw new InvalidStorageKeyError(`Invalid public asset key: ${objectKey}`);
  }
  return normalized;
};

/**
 * Ensures a static email asset (such as `assets/amcoeur_logo.jpg`) exists in the Tigris bucket
 * when public CDN URLs are enabled. Uses an in-memory cache and HeadObject check so it is
 * idempotent across campaign sends.
 */
export const ensurePublicAssetUploaded = async (
  objectKey: string,
  localFilePath: string,
): Promise<boolean> => {
  if (!isS3StorageEnabled()) {
    return false;
  }

  const key = validatePublicAssetKey(objectKey);
  if (uploadedPublicAssets.has(key)) {
    return true;
  }

  if (!fs.existsSync(localFilePath)) {
    return false;
  }

  const client = getS3Client();
  const bucket = process.env.BUCKET_NAME;

  try {
    await client.send(
      new HeadObjectCommand({
        Bucket: bucket,
        Key: key,
      }),
    );
    uploadedPublicAssets.add(key);
    return true;
  } catch {
    // Asset does not exist in bucket yet — upload it below
  }

  const body = await fs.promises.readFile(localFilePath);
  await client.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: guessContentType(key),
      CacheControl: CACHE_CONTROL_IMMUTABLE,
    }),
  );
  uploadedPublicAssets.add(key);
  return true;
};

export const uploadBuffer = async (
  buffer: Buffer,
  filename: string,
  contentType?: string,
): Promise<string> => {
  const key = sanitizeStorageKey(filename);
  const resolvedContentType = contentType || guessContentType(key);

  if (isS3StorageEnabled()) {
    await getS3Client().send(
      new PutObjectCommand({
        Bucket: process.env.BUCKET_NAME,
        Key: key,
        Body: buffer,
        ContentType: resolvedContentType,
        CacheControl: CACHE_CONTROL_IMMUTABLE,
      }),
    );
    return key;
  }

  const uploadsDir = getLocalUploadsDir();
  if (!fs.existsSync(uploadsDir)) {
    fs.mkdirSync(uploadsDir, { recursive: true });
  }
  await fs.promises.writeFile(path.join(uploadsDir, key), buffer);
  return key;
};

export const uploadMulterFile = async (
  file: Express.Multer.File,
  prefix?: string,
): Promise<string> => {
  const filename = generateStorageFilename(file.originalname, prefix);
  return uploadBuffer(file.buffer, filename, file.mimetype);
};

export const objectExistsInS3 = async (filename: string): Promise<boolean> => {
  if (!isS3StorageEnabled()) {
    return false;
  }
  const key = sanitizeStorageKey(filename);
  try {
    await getS3Client().send(
      new HeadObjectCommand({
        Bucket: process.env.BUCKET_NAME,
        Key: key,
      }),
    );
    return true;
  } catch {
    return false;
  }
};

export const deleteStoredImage = async (
  imageUrlOrKey: string,
): Promise<void> => {
  const key = sanitizeStorageKey(imageUrlOrKey);

  if (isS3StorageEnabled()) {
    await getS3Client().send(
      new DeleteObjectCommand({
        Bucket: process.env.BUCKET_NAME,
        Key: key,
      }),
    );
  }

  // Also clean up any legacy local file if still present
  const localPath = path.join(getLocalUploadsDir(), key);
  if (fs.existsSync(localPath)) {
    fs.unlinkSync(localPath);
  }
};

export type StoredImageStream = {
  body: Readable;
  contentType: string;
  contentLength?: number;
  etag?: string;
};

const readLocalImage = (key: string): StoredImageStream | null => {
  const localPath = path.join(getLocalUploadsDir(), key);
  if (!fs.existsSync(localPath)) {
    return null;
  }
  const stat = fs.statSync(localPath);
  return {
    body: fs.createReadStream(localPath),
    contentType: guessContentType(key),
    contentLength: stat.size,
  };
};

export const getStoredImage = async (
  filename: string,
): Promise<StoredImageStream | null> => {
  const key = sanitizeStorageKey(filename);

  if (isS3StorageEnabled()) {
    try {
      const response = await getS3Client().send(
        new GetObjectCommand({
          Bucket: process.env.BUCKET_NAME,
          Key: key,
        }),
      );
      if (response.Body) {
        return {
          body: response.Body as Readable,
          contentType: response.ContentType || guessContentType(key),
          contentLength: response.ContentLength,
          etag: response.ETag,
        };
      }
    } catch (err: unknown) {
      const code = (
        err as { name?: string; $metadata?: { httpStatusCode?: number } }
      )?.name;
      const status = (err as { $metadata?: { httpStatusCode?: number } })
        ?.$metadata?.httpStatusCode;
      if (code !== "NoSuchKey" && status !== 404) {
        throw err;
      }
      // Fallback to local volume during phased migration before volume detachment
      return readLocalImage(key);
    }
  }

  return readLocalImage(key);
};
