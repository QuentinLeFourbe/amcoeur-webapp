import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Contact from "../../models/contact.js";
import Unsubscribe from "../../models/unsubscribe.js";
import * as jobService from "../../services/jobService.js";
import * as mailingListService from "../../services/mailingListService.js";
import {
  executeSyncJob,
  removeSubscriber,
  syncWithOVH,
} from "../emailing.js";

vi.mock("../../models/contact.js", () => ({
  default: {
    find: vi.fn(),
    countDocuments: vi.fn(),
  },
}));

vi.mock("../../models/unsubscribe.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../models/unsubscribe.js")>();
  return {
    ...actual,
    default: Object.assign(actual.default, {
      find: vi.fn(),
      findOneAndUpdate: vi.fn(),
      countDocuments: vi.fn(),
    }),
  };
});

vi.mock("../../services/jobService.js", () => ({
  acquireSyncLock: vi.fn(),
  createSyncJob: vi.fn(),
  getActiveSyncJobId: vi.fn(),
  getSyncJob: vi.fn(),
  releaseSyncLock: vi.fn(),
  updateSyncJob: vi.fn(),
}));

vi.mock("../../services/mailingListService.js", async (importOriginal) => {
  const actual =
    await importOriginal<typeof import("../../services/mailingListService.js")>();
  return {
    ...actual,
    addSubscriberToMailingList: vi.fn(),
    getMailingListSubscribers: vi.fn(),
    getMailingListSubscribersWithMeta: vi.fn(),
    invalidateMailingListCache: vi.fn(),
    removeFromMailingList: vi.fn(),
  };
});

vi.mock("../../services/mailService.js", () => ({
  sendEmail: vi.fn(),
}));

vi.mock("../../utils/logger.js", () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

const createMockResponse = () => {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    send: vi.fn().mockReturnThis(),
  };
  return res as unknown as Response & {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
    send: ReturnType<typeof vi.fn>;
  };
};

describe("emailing controller", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("Unsubscribe model schema", () => {
    it("enforces a unique normalized lowercase email index", () => {
      const emailPath = Unsubscribe.schema.path("email") as unknown as {
        options: Record<string, unknown>;
      };
      expect(emailPath.options.unique).toBe(true);
      expect(emailPath.options.lowercase).toBe(true);
      expect(emailPath.options.trim).toBe(true);
    });
  });

  describe("syncWithOVH", () => {
    it("forces a fresh OVH fetch on dry-run and returns fetchedAt with summary", async () => {
      vi.mocked(Contact.find).mockResolvedValue([
        { email: "new@example.com" },
        { email: "existing@example.com" },
        { email: "unsub@example.com" },
      ] as never);
      vi.mocked(Unsubscribe.find).mockReturnValue({
        select: vi.fn().mockResolvedValue([{ email: "unsub@example.com" }]),
      } as never);
      vi.mocked(
        mailingListService.getMailingListSubscribersWithMeta,
      ).mockResolvedValue({
        subscribers: ["existing@example.com", "unsub@example.com"],
        fetchedAt: "2026-12-12T12:00:00.000Z",
        fromCache: false,
      });

      const req = { query: { dryRun: "true" } } as unknown as Request;
      const res = createMockResponse();

      await syncWithOVH(req, res);

      expect(
        mailingListService.getMailingListSubscribersWithMeta,
      ).toHaveBeenCalledWith("amcoeur.org", "amcoeur", { forceRefresh: true });
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        message: "Aperçu de la synchronisation",
        fetchedAt: "2026-12-12T12:00:00.000Z",
        summary: {
          toAddCount: 1,
          toRemoveCount: 1,
          ignoredUnsubscribedCount: 1,
          alreadyInOvhCount: 1,
        },
      });
    });

    it("returns 500 when OVH fetch fails instead of syncing against an empty list", async () => {
      vi.mocked(Contact.find).mockResolvedValue([
        { email: "new@example.com" },
      ] as never);
      vi.mocked(Unsubscribe.find).mockReturnValue({
        select: vi.fn().mockResolvedValue([]),
      } as never);
      vi.mocked(
        mailingListService.getMailingListSubscribersWithMeta,
      ).mockRejectedValue(
        new mailingListService.OvhApiError("OVH unreachable", 503),
      );

      const req = { query: { dryRun: "false" } } as unknown as Request;
      const res = createMockResponse();

      await syncWithOVH(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(jobService.acquireSyncLock).not.toHaveBeenCalled();
      expect(jobService.createSyncJob).not.toHaveBeenCalled();
    });

    it("returns 409 Conflict with activeJobId when another sync job holds the lock", async () => {
      vi.mocked(Contact.find).mockResolvedValue([
        { email: "new@example.com" },
      ] as never);
      vi.mocked(Unsubscribe.find).mockReturnValue({
        select: vi.fn().mockResolvedValue([]),
      } as never);
      vi.mocked(
        mailingListService.getMailingListSubscribersWithMeta,
      ).mockResolvedValue({
        subscribers: [],
        fetchedAt: "2026-12-12T12:00:00.000Z",
        fromCache: false,
      });
      vi.mocked(jobService.acquireSyncLock).mockResolvedValue(false);
      vi.mocked(jobService.getActiveSyncJobId).mockResolvedValue("running-job-42");

      const req = { query: { dryRun: "false" } } as unknown as Request;
      const res = createMockResponse();

      await syncWithOVH(req, res);

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith({
        message: "Une synchronisation est déjà en cours",
        activeJobId: "running-job-42",
      });
      expect(jobService.createSyncJob).not.toHaveBeenCalled();
    });

    it("releases the lock if createSyncJob fails before background execution", async () => {
      vi.mocked(Contact.find).mockResolvedValue([] as never);
      vi.mocked(Unsubscribe.find).mockReturnValue({
        select: vi.fn().mockResolvedValue([]),
      } as never);
      vi.mocked(
        mailingListService.getMailingListSubscribersWithMeta,
      ).mockResolvedValue({
        subscribers: [],
        fetchedAt: "2026-12-12T12:00:00.000Z",
        fromCache: false,
      });
      vi.mocked(jobService.acquireSyncLock).mockResolvedValue(true);
      vi.mocked(jobService.createSyncJob).mockRejectedValue(
        new Error("Redis write failed"),
      );

      const req = { query: { dryRun: "false" } } as unknown as Request;
      const res = createMockResponse();

      await syncWithOVH(req, res);

      expect(jobService.releaseSyncLock).toHaveBeenCalledTimes(1);
      expect(res.status).toHaveBeenCalledWith(500);
    });
  });

  describe("executeSyncJob", () => {
    it("tracks per-email failures, invalidates cache once at completion, and releases lock", async () => {
      vi.mocked(mailingListService.addSubscriberToMailingList)
        .mockResolvedValueOnce({ alreadyPresent: false })
        .mockRejectedValueOnce(
          new mailingListService.OvhApiError("Rate limit exceeded", 429),
        )
        .mockResolvedValueOnce({ alreadyPresent: true });
      vi.mocked(mailingListService.removeFromMailingList)
        .mockResolvedValueOnce({ notFound: false })
        .mockRejectedValueOnce(
          new mailingListService.OvhApiError("OVH server error", 500),
        );

      await executeSyncJob({
        jobId: "job-1",
        domain: "amcoeur.org",
        mailingList: "amcoeur",
        toAdd: ["ok@example.com", "fail-add@example.com", "dup@example.com"],
        toRemove: ["gone@example.com", "fail-remove@example.com"],
      });

      expect(mailingListService.addSubscriberToMailingList).toHaveBeenCalledWith(
        "amcoeur.org",
        "amcoeur",
        "ok@example.com",
        { invalidateCache: false },
      );
      expect(mailingListService.removeFromMailingList).toHaveBeenCalledWith(
        "amcoeur.org",
        "amcoeur",
        "gone@example.com",
        { invalidateCache: false },
      );

      // Une seule invalidation du cache Redis en fin de job
      expect(mailingListService.invalidateMailingListCache).toHaveBeenCalledTimes(1);
      expect(mailingListService.invalidateMailingListCache).toHaveBeenCalledWith(
        "amcoeur.org",
        "amcoeur",
      );

      // Statut final complet avec les erreurs détaillées
      expect(jobService.updateSyncJob).toHaveBeenLastCalledWith("job-1", {
        status: "completed",
        processed: 5,
        added: 1,
        removed: 1,
        errors: 2,
        failedItems: [
          {
            email: "fail-add@example.com",
            action: "add",
            reason: "Rate limit exceeded",
          },
          {
            email: "fail-remove@example.com",
            action: "remove",
            reason: "OVH server error",
          },
        ],
      });

      expect(jobService.releaseSyncLock).toHaveBeenCalledWith("job-1");
    });

    it("does not invalidate cache when no subscribers were actually added or removed", async () => {
      vi.mocked(mailingListService.addSubscriberToMailingList).mockRejectedValue(
        new mailingListService.OvhApiError("Forbidden", 403),
      );

      await executeSyncJob({
        jobId: "job-2",
        domain: "amcoeur.org",
        mailingList: "amcoeur",
        toAdd: ["blocked@example.com"],
        toRemove: [],
      });

      expect(mailingListService.invalidateMailingListCache).not.toHaveBeenCalled();
      expect(jobService.releaseSyncLock).toHaveBeenCalledWith("job-2");
    });

    it("marks job failed and still releases lock if an unexpected error occurs", async () => {
      vi.mocked(jobService.updateSyncJob)
        .mockRejectedValueOnce(new Error("Redis connection lost"))
        .mockResolvedValueOnce(undefined);

      await executeSyncJob({
        jobId: "job-fatal",
        domain: "amcoeur.org",
        mailingList: "amcoeur",
        toAdd: [],
        toRemove: [],
      });

      expect(jobService.updateSyncJob).toHaveBeenLastCalledWith("job-fatal", {
        status: "failed",
        error: "Redis connection lost",
        failedItems: [],
      });
      expect(jobService.releaseSyncLock).toHaveBeenCalledWith("job-fatal");
    });
  });

  describe("removeSubscriber", () => {
    it("normalizes email param, removes from OVH, and records unsubscribe", async () => {
      vi.mocked(mailingListService.removeFromMailingList).mockResolvedValue({
        notFound: false,
      });
      vi.mocked(Unsubscribe.findOneAndUpdate).mockResolvedValue({} as never);

      const req = {
        params: { email: " User+Tag@Example.COM " },
      } as unknown as Request;
      const res = createMockResponse();

      await removeSubscriber(req, res);

      expect(mailingListService.removeFromMailingList).toHaveBeenCalledWith(
        "amcoeur.org",
        "amcoeur",
        "user+tag@example.com",
      );
      expect(Unsubscribe.findOneAndUpdate).toHaveBeenCalledWith(
        { email: "user+tag@example.com" },
        expect.objectContaining({
          $set: expect.objectContaining({ sentToAdmin: false }),
        }),
        { upsert: true },
      );
      expect(res.status).toHaveBeenCalledWith(200);
    });

    it("returns 500 and does not record unsubscribe if OVH removal fails", async () => {
      vi.mocked(mailingListService.removeFromMailingList).mockRejectedValue(
        new mailingListService.OvhApiError("OVH failure", 500),
      );

      const req = {
        params: { email: "user@example.com" },
      } as unknown as Request;
      const res = createMockResponse();

      await removeSubscriber(req, res);

      expect(Unsubscribe.findOneAndUpdate).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(500);
    });
  });
});
