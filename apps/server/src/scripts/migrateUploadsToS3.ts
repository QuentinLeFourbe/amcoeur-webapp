import "dotenv/config";

import {
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from "@aws-sdk/client-s3";
import fs from "fs";
import path from "path";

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

const guessContentType = (filename: string): string => {
  const ext = path.extname(filename).toLowerCase();
  return MIME_BY_EXTENSION[ext] || "application/octet-stream";
};

/**
 * One-shot script to copy existing images from a local Fly volume into Tigris / S3.
 *
 * Usage inside `fly ssh console`:
 *   node /app/apps/server/src/scripts/migrateUploadsToS3.ts
 */
const run = async () => {
  const bucket = process.env.BUCKET_NAME;
  if (!bucket) {
    console.error("Missing BUCKET_NAME environment variable.");
    process.exit(1);
  }

  const uploadsDir =
    process.argv[2] ||
    (process.env.FLY_APP_NAME
      ? "/app/apps/server/uploads"
      : path.join(process.cwd(), "apps/server/uploads"));

  if (!fs.existsSync(uploadsDir)) {
    console.error(`Uploads directory not found: ${uploadsDir}`);
    process.exit(1);
  }

  const s3 = new S3Client({
    region: process.env.AWS_REGION || "auto",
    endpoint: process.env.AWS_ENDPOINT_URL_S3,
    forcePathStyle: process.env.S3_FORCE_PATH_STYLE === "true",
  });

  const entries = fs
    .readdirSync(uploadsDir, { withFileTypes: true })
    .filter((entry) => entry.isFile());

  console.log(
    `Found ${entries.length} file(s) in ${uploadsDir}. Syncing to bucket "${bucket}"...`,
  );

  let uploaded = 0;
  let skipped = 0;
  let failed = 0;

  for (const entry of entries) {
    const key = entry.name;
    const fullPath = path.join(uploadsDir, key);

    try {
      await s3.send(new HeadObjectCommand({ Bucket: bucket, Key: key }));
      skipped++;
      continue;
    } catch {
      // Object does not exist yet — proceed to upload
    }

    try {
      const body = await fs.promises.readFile(fullPath);
      await s3.send(
        new PutObjectCommand({
          Bucket: bucket,
          Key: key,
          Body: body,
          ContentType: guessContentType(key),
          CacheControl: "public, max-age=31536000, immutable",
        }),
      );
      uploaded++;
      console.log(`Uploaded: ${key}`);
    } catch (err) {
      failed++;
      console.error(`Failed to upload ${key}:`, err);
    }
  }

  console.log(
    `Migration finished: ${uploaded} uploaded, ${skipped} already present, ${failed} failed.`,
  );

  if (failed > 0) {
    process.exit(1);
  }
};

run();
