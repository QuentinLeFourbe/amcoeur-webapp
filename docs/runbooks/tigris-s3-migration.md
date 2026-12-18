---
title: Tigris S3 Image Storage Migration Runbook
type: runbook
status: active
scope: [infra, server]
jira: [AMC-23]
updated: 2026-12-18
---

# Tigris S3 Image Storage Migration Runbook

## 1. When to Use

Use this runbook when rolling out Fly.io Tigris S3 object storage (`BUCKET_NAME` + `S3_PUBLIC_BASE_URL`) on `amcoeur-webapp` without losing existing uploaded images stored on the Fly.io volume (`/app/apps/server/uploads`) and without breaking images in sent newsletters while machines are scaled to zero (`min_machines_running = 0`).

## 2. Architecture Overview

```mermaid
flowchart LR
  Upload["Admin / Campaign Upload"] --> Multer["Multer MemoryStorage"]
  Multer --> Storage["storageService (S3Client)"]
  Storage -->|PutObject| Tigris["Tigris S3 Bucket (Public)"]

  LegacyClient["Existing DB & Old Emails (/images/:filename)"] --> ExpressProxy["Express GET /images/:filename"]
  ExpressProxy -->|1. GetObject| Tigris
  ExpressProxy -.->|2. NoSuchKey fallback while mounts attached| Volume["Fly Volume (/app/apps/server/uploads)"]

  MailClient["Mail Clients (Gmail / Apple Mail)"] -->|Direct HTTPS via S3_PUBLIC_BASE_URL| Tigris
```

- **Backward compatibility (`/images/:filename`)**: Existing adoption, page, and older email URLs (`https://api.amcoeur.org/images/<key>` or `/api/images/<key>`) continue to work via `apps/server/src/routes/image.ts` with immutable cache headers (`ETag` / `304`). While `[mounts]` remains attached, any file not yet uploaded to S3 falls back to `/app/apps/server/uploads`.
- **Direct public CDN URLs for emails (`S3_PUBLIC_BASE_URL`)**: When `S3_PUBLIC_BASE_URL` is configured (e.g. `https://<bucket>.t3.tigrisfiles.io`), `processEmailImage` and `sendCampaign` generate direct CDN URLs (`${S3_PUBLIC_BASE_URL}/<key>` and `${S3_PUBLIC_BASE_URL}/assets/amcoeur_logo.jpg`) so email client image proxies never wait on a Fly.io cold start.
- **Local development**: When `BUCKET_NAME` and `S3_PUBLIC_BASE_URL` are unset, uploads automatically fall back to `apps/server/uploads` and `${API_URL}/images/<key>`.

## 3. Prerequisites

- Authenticated `flyctl` CLI with access to the `amcoeur-webapp` app.
- Environment variables / Fly secrets used by `apps/server/src/services/storageService.ts` and `apps/server/src/scripts/migrateUploadsToS3.ts` *(never commit actual values)*:
  - Auto-injected by `fly storage create --public`: `BUCKET_NAME`, `AWS_ACCESS_KEY_ID`, `AWS_SECRET_ACCESS_KEY`, `AWS_ENDPOINT_URL_S3`, `AWS_REGION`
  - Configured manually for direct newsletter CDN links: `S3_PUBLIC_BASE_URL` (no trailing slash)

## 4. Zero-Downtime Cutover Procedure

Execute these steps **in order** so no image URL returns `404` during the transition:

1. **Provision a public Tigris bucket on Fly.io** *(injects `BUCKET_NAME` and AWS credentials as Fly secrets)*:
   ```bash
   fly storage create --public -a amcoeur-webapp
   ```

2. **Configure `S3_PUBLIC_BASE_URL` on Fly.io** *(replace `<BUCKET_NAME>` with the bucket name output in step 1, or your custom CDN domain such as `https://images.amcoeur.org`)*:
   ```bash
   fly secrets set S3_PUBLIC_BASE_URL="https://<BUCKET_NAME>.t3.tigrisfiles.io" -a amcoeur-webapp
   ```

3. **Deploy while keeping `[mounts]` in `fly.toml`**:
   - Ensure `[mounts]` (`source="images"`, `destination="/app/apps/server/uploads"`) is still present in `fly.toml`.
   - Deploy (or merge the PR to `main` so CI deploys): new uploads go straight to Tigris S3, while older images remain served seamlessly via the `/images/:filename` volume fallback.

4. **Copy all existing volume images & static email logo to Tigris via SSH** *(idempotent — skips existing S3 objects and never deletes local volume files)*:
   ```bash
   fly ssh console -a amcoeur-webapp
   # Preview what will be copied first (optional dry run):
   node /app/apps/server/src/scripts/migrateUploadsToS3.ts --dry-run
   # Execute the copy:
   node /app/apps/server/src/scripts/migrateUploadsToS3.ts
   ```
   Confirm the summary reports `0 failed`.

5. **Verify live images in production**:
   - Load showcase pages, existing adoptions, and backoffice admin previews (`/api/images/<key>` -> `200`, `Cache-Control: public, max-age=31536000, immutable`).
   - Verify direct CDN access to the logo: `curl -I "${S3_PUBLIC_BASE_URL}/assets/amcoeur_logo.jpg"` returns `200 OK`.
   - Send a test newsletter with at least one image from the backoffice, let the Fly.io machine auto-stop, and confirm the images still load in Gmail/Apple Mail without waking up the machine.

6. **Detach `[mounts]` from `fly.toml` and redeploy**:
   - Once step 5 succeeds with zero errors, remove the `[mounts]` section from `fly.toml`, commit, and redeploy.
   - Keep the old Fly volume (`fly volumes list -a amcoeur-webapp`) or a snapshot for a few days as a safety backup before destroying it.
   - Multiple machines (`fly scale count 2 -a amcoeur-webapp`) can now run safely without shared local storage.

## 5. Verification

- Migration script finishes with `0 failed`:
  `Migration finished: <N> uploaded, <M> already present, 0 failed.`
- Express image proxy returns `200` (and `304` on matching `If-None-Match` / `ETag`) from S3 with `mounts` removed.
- New newsletter campaigns contain direct `${S3_PUBLIC_BASE_URL}/...` URLs in rendered HTML/text.

## 6. Rollback & Troubleshooting

- **Missing images after detaching `[mounts]`**: Re-add the `[mounts]` block in `fly.toml` targeting the still-retained Fly `images` volume and redeploy, then re-run `node /app/apps/server/src/scripts/migrateUploadsToS3.ts`.
- **`S3_PUBLIC_BASE_URL` returns `403 Forbidden`**: Verify the Tigris bucket was created with `--public` (or update the bucket policy in Fly/Tigris console to allow public `s3:GetObject`). Unset `S3_PUBLIC_BASE_URL` temporarily via `fly secrets unset S3_PUBLIC_BASE_URL -a amcoeur-webapp` to fall back immediately to `${API_URL}/images/...`.
- **Wrong S3 endpoint / signature error**: Confirm `AWS_ENDPOINT_URL_S3`, `AWS_REGION`, `AWS_ACCESS_KEY_ID`, and `AWS_SECRET_ACCESS_KEY` match the values provisioned by `fly storage create`.
