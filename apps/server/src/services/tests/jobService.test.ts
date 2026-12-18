import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  acquireSyncLock,
  createSyncJob,
  getActiveSyncJobId,
  getSyncJob,
  releaseSyncLock,
  updateSyncJob,
} from "../jobService.js";
import * as redisService from "../redisService.js";

vi.mock("../redisService.js", () => ({
  acquireLock: vi.fn(),
  getCache: vi.fn(),
  getLockOwner: vi.fn(),
  releaseLock: vi.fn(),
  setCache: vi.fn(),
}));

describe("jobService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("creates a sync job with empty failedItems and persists it in Redis", async () => {
    const job = await createSyncJob("job-123", 10);

    expect(job.id).toBe("job-123");
    expect(job.status).toBe("pending");
    expect(job.total).toBe(10);
    expect(job.repatriated).toBe(0);
    expect(job.failedItems).toEqual([]);
    expect(redisService.setCache).toHaveBeenCalledWith(
      "sync_job_job-123",
      job,
      7200,
    );
  });

  it("updates an existing sync job with failedItems", async () => {
    const existing = {
      id: "job-123",
      status: "processing" as const,
      total: 2,
      processed: 0,
      added: 0,
      removed: 0,
      repatriated: 0,
      errors: 0,
      failedItems: [],
      startedAt: new Date("2026-12-12T10:00:00.000Z"),
      updatedAt: new Date("2026-12-12T10:00:00.000Z"),
    };
    vi.mocked(redisService.getCache).mockResolvedValue(existing);

    await updateSyncJob("job-123", {
      status: "completed",
      processed: 2,
      errors: 1,
      failedItems: [{ email: "bad@example.com", action: "add", reason: "OVH 500" }],
    });

    expect(redisService.setCache).toHaveBeenCalledWith(
      "sync_job_job-123",
      expect.objectContaining({
        status: "completed",
        processed: 2,
        errors: 1,
        failedItems: [
          { email: "bad@example.com", action: "add", reason: "OVH 500" },
        ],
      }),
      7200,
    );
  });

  it("retrieves sync job from Redis", async () => {
    vi.mocked(redisService.getCache).mockResolvedValue({ id: "job-123" });

    const result = await getSyncJob("job-123");

    expect(result).toEqual({ id: "job-123" });
    expect(redisService.getCache).toHaveBeenCalledWith("sync_job_job-123");
  });

  it("delegates concurrency lock operations to Redis with sync lock key", async () => {
    vi.mocked(redisService.acquireLock).mockResolvedValue(true);
    vi.mocked(redisService.getLockOwner).mockResolvedValue("job-123");

    expect(await acquireSyncLock("job-123")).toBe(true);
    expect(redisService.acquireLock).toHaveBeenCalledWith(
      "sync_job_active_lock",
      "job-123",
      1800,
    );

    expect(await getActiveSyncJobId()).toBe("job-123");
    expect(redisService.getLockOwner).toHaveBeenCalledWith(
      "sync_job_active_lock",
    );

    await releaseSyncLock("job-123");
    expect(redisService.releaseLock).toHaveBeenCalledWith(
      "sync_job_active_lock",
      "job-123",
    );
  });
});
