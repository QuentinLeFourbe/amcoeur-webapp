import "dotenv/config";

import {
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import fs from "fs";
import path from "path";
import { pathToFileURL } from "url";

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

const guessContentType = (filename: string): string => {
  const ext = path.extname(filename).toLowerCase();
  return MIME_BY_EXTENSION[ext] || "application/octet-stream";
};

export type MigrationS3Client = Pick<S3Client, "send">;

export interface MigrateUploadsOptions {
  bucket?: string;
  uploadsDir?: string;
  assetsLogoPath?: string;
  dryRun?: boolean;
  s3Client?: MigrationS3Client;
}

export interface MigrateUploadsResult {
  uploaded: number;
  skipped: number;
  failed: number;
  totalFiles: number;
}

/**
 * Idempotently copies a single local file to the target S3 key if it does not yet exist.
 */
const syncFileToS3 = async (params: {
  s3: MigrationS3Client;
  bucket: string;
  key: string;
  fullPath: string;
  dryRun: boolean;
}): Promise<"uploaded" | "skipped"> => {
  const { s3, bucket, key, fullPath, dryRun } = params;

  try {
    await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
    return "skipped";
  } catch {
    // Object does not exist yet — proceed to upload
  }

  if (dryRun) {
    console.log(`[DRY-RUN] Would upload: ${key}`);
    return "uploaded";
  }

  const body = await fs.promises.readFile(fullPath);
  await s3.send(
    new PutObjectCommand({
      Bucket: bucket,
      Key: key,
      Body: body,
      ContentType: guessContentType(key),
      CacheControl: CACHE_CONTROL_IMMUTABLE,
    }),
  );
  console.log(`Uploaded: ${key}`);
  return "uploaded";
};

/**
 * One-shot idempotent migration from local `/app/apps/server/uploads` (and static logo asset)
 * to Fly.io Tigris S3 without deleting source files on the volume.
 *
 * Uses erasable TypeScript syntax so Node 26 can run this file directly inside `fly ssh console`:
 *   node /app/apps/server/src/scripts/migrateUploadsToS3.ts [--dry-run] [uploadsDir]
 */
export const migrateUploadsToS3 = async (
  options: MigrateUploadsOptions = {},
): Promise<MigrateUploadsResult> => {
  const dryRun = Boolean(options.dryRun);
  const bucket = options.bucket ?? process.env.BUCKET_NAME;
  if (!bucket && !dryRun) {
    throw new Error("Missing BUCKET_NAME environment variable.");
  }

  const uploadsDir =
    options.uploadsDir ??
    (process.env.FLY_APP_NAME
      ? "/app/apps/server/uploads"
      : path.join(process.cwd(), "apps/server/uploads"));

  if (!fs.existsSync(uploadsDir)) {
    throw new Error(`Uploads directory not found: ${uploadsDir}`);
  }

  const assetsLogoPath =
    options.assetsLogoPath ??
    path.join(process.cwd(), "apps/server/assets/amcoeur_logo.jpg");

  const entries = fs
    .readdirSync(uploadsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile())
    .map((entry) => ({
      key: entry.name,
      fullPath: path.join(uploadsDir, entry.name),
    }));

  if (fs.existsSync(assetsLogoPath)) {
    entries.push({
      key: "assets/amcoeur_logo.jpg",
      fullPath: assetsLogoPath,
    });
  }

  console.log(
    `Found ${entries.length} file(s) to check in ${uploadsDir}${dryRun ? " [DRY-RUN]" : ""}. Target bucket: "${bucket || "(unset)"}"`,
  );

  if (dryRun && !bucket && !options.s3Client) {
    for (const item of entries) {
      console.log(`[DRY-RUN] Would sync: ${item.key} <- ${item.fullPath}`);
    }
    return {
      uploaded: entries.length,
      skipped: 0,
      failed: 0,
      totalFiles: entries.length,
    };
  }

  const resolvedBucket = bucket as string;
  const s3 =
    options.s3Client ??
    new S3Client({
      region: process.env.AWS_REGION || "auto",
      endpoint: process.env.AWS_ENDPOINT_URL_S3,
      forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
    });

  let uploaded = 0;
  let skipped = 0;
  let failed = 0;

  for (const item of entries) {
    try {
      const outcome = await syncFileToS3({
        s3,
        bucket: resolvedBucket,
        key: item.key,
        fullPath: item.fullPath,
        dryRun,
      });
      if (outcome === "skipped") {
        skipped++;
      } else {
        uploaded++;
      }
    } catch (err) {
      failed++;
      console.error(`Failed to upload ${item.key}:`, err);
    }
  }

  console.log(
    `Migration finished: ${uploaded} uploaded, ${skipped} already present, ${failed} failed.`,
  );

  return {
    uploaded,
    skipped,
    failed,
    totalFiles: entries.length,
  };
};

const runCli = async (): Promise<void> => {
  const args = process.argv.slice(2);
  const dryRun = args.includes("--dry-run");
  const positionalDir = args.find((arg) => !arg.startsWith("-"));

  try {
    const result = await migrateUploadsToS3({
      uploadsDir: positionalDir,
      dryRun,
    });
    if (result.failed > 0) {
      process.exit(1);
    }
  } catch (err) {
    console.error(err instanceof Error ? err.message : err);
    process.exit(1);
  }
};

const invokedPath = process.argv[1]
  ? pathToFileURL(path.resolve(process.argv[1])).href
  : "";

if (import.meta.url === invokedPath) {
  void runCli();
}
