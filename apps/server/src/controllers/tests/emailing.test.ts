import { EmailBlockType } from "@amcoeur/types";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Campaign from "../../models/campaign.js";
import Contact from "../../models/contact.js";
import Unsubscribe from "../../models/unsubscribe.js";
import * as emailGeneratorService from "../../services/emailGeneratorService.js";
import * as imageProcessingService from "../../services/imageProcessingService.js";
import * as jobService from "../../services/jobService.js";
import * as mailingListService from "../../services/mailingListService.js";
import * as mailService from "../../services/mailService.js";
import * as storageService from "../../services/storageService.js";
import {
  addOvhSubscriber,
  addUnsubscribe,
  buildCampaignUnsubscriptionUrl,
  buildEnrichedOvhSubscribers,
  buildEnrichedUnsubscribes,
  bulkRemoveOvhSubscribers,
  computeOvhHealthAudit,
  computeSyncPlan,
  executeSyncJob,
  exportOVHList,
  getCampaigns,
  getMailingListStats,
  getOvhHealthAudit,
  getOvhSubscribers,
  getUnsubscribes,
  normalizeOvhSubscriberFilter,
  purgeUnsubscribedFromOvh,
  removeSubscriber,
  removeUnsubscribe,
  repatriateOvhSubscribers,
  resolveCampaignFileSlots,
  sendCampaign,
  syncWithOVH,
  toCampaignBlockSnapshots,
} from "../emailing.js";

vi.mock("../../models/campaign.js", () => ({
  default: {
    create: vi.fn(),
    find: vi.fn(),
    countDocuments: vi.fn(),
  },
}));

vi.mock("../../models/contact.js", () => ({
  default: {
    find: vi.fn(),
    findOneAndUpdate: vi.fn(),
    countDocuments: vi.fn(),
  },
}));

vi.mock("../../models/unsubscribe.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../../models/unsubscribe.js")>();
  return {
    ...actual,
    default: Object.assign(actual.default, {
      find: vi.fn(),
      findOne: vi.fn(),
      findOneAndUpdate: vi.fn(),
      deleteOne: vi.fn(),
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

vi.mock("../../services/emailGeneratorService.js", () => ({
  generateEmailHtml: vi.fn(),
  generateEmailText: vi.fn(),
}));

vi.mock("../../services/imageProcessingService.js", () => ({
  DEFAULT_EMAIL_IMAGE_TARGET_WIDTH: 1200,
  processEmailImage: vi.fn(),
}));

vi.mock("../../services/storageService.js", () => ({
  buildEmailAssetBaseUrl: vi.fn(() => "https://api.amcoeur.org"),
  deleteStoredImage: vi.fn().mockResolvedValue(undefined),
  ensurePublicAssetUploaded: vi.fn().mockResolvedValue(true),
  getPublicImageBaseUrl: vi.fn(() => null),
  isS3StorageEnabled: vi.fn(() => false),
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
    setHeader: vi.fn().mockReturnThis(),
  };
  return res as unknown as Response & {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
    send: ReturnType<typeof vi.fn>;
    setHeader: ReturnType<typeof vi.fn>;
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
          ovhOnlyCount: 0,
          ignoredUnsubscribedCount: 1,
          invalidLocalContactsCount: 0,
          alreadyInOvhCount: 1,
        },
        buckets: {
          toAdd: ["new@example.com"],
          unsubscribedToRemove: ["unsub@example.com"],
          ovhOnly: [],
          ignoredUnsubscribed: ["unsub@example.com"],
          invalidLocalContacts: [],
        },
      });
    });

    it("returns 400 when invalid sync options are provided", async () => {
      const req = {
        query: { dryRun: "false" },
        body: { ovhOnlyAction: "invalid_mode" },
      } as unknown as Request;
      const res = createMockResponse();

      await syncWithOVH(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(jobService.acquireSyncLock).not.toHaveBeenCalled();
    });

    it("applies composable sync options (addLocalContacts, removeUnsubscribed, ovhOnlyAction)", async () => {
      vi.mocked(Contact.find).mockResolvedValue([
        { email: "new@example.com" },
        { email: "synced@example.com" },
      ] as never);
      vi.mocked(Unsubscribe.find).mockReturnValue({
        select: vi.fn().mockResolvedValue([{ email: "unsub@example.com" }]),
      } as never);
      vi.mocked(
        mailingListService.getMailingListSubscribersWithMeta,
      ).mockResolvedValue({
        subscribers: [
          "synced@example.com",
          "unsub@example.com",
          "orphan@example.com",
        ],
        fetchedAt: "2026-12-18T10:00:00.000Z",
        fromCache: false,
      });
      vi.mocked(jobService.acquireSyncLock).mockResolvedValue(true);
      vi.mocked(jobService.createSyncJob).mockResolvedValue({
        id: "job-custom",
        status: "pending",
        total: 2,
        processed: 0,
        added: 0,
        removed: 0,
        repatriated: 0,
        errors: 0,
        failedItems: [],
        startedAt: new Date(),
        updatedAt: new Date(),
      });
      vi.mocked(mailingListService.removeFromMailingList).mockResolvedValue({
        notFound: false,
      });
      vi.mocked(Contact.findOneAndUpdate).mockResolvedValue({} as never);

      const req = {
        query: { dryRun: "false" },
        body: {
          addLocalContacts: false,
          removeUnsubscribed: true,
          ovhOnlyAction: "repatriate_to_local",
        },
      } as unknown as Request;
      const res = createMockResponse();

      await syncWithOVH(req, res);

      // Total actions = 0 adds + 1 unsub removal + 1 ovh_only repatriation = 2
      expect(jobService.createSyncJob).toHaveBeenCalledWith(expect.any(String), 2);
      expect(res.status).toHaveBeenCalledWith(202);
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

      // Full final status with per-email error breakdown
      expect(jobService.updateSyncJob).toHaveBeenLastCalledWith("job-1", {
        status: "completed",
        processed: 5,
        added: 1,
        removed: 1,
        repatriated: 0,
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

    it("repatriates ovh_only emails into local Contacts and records repatriate errors without invalidating OVH cache", async () => {
      vi.mocked(Contact.findOneAndUpdate)
        .mockResolvedValueOnce({} as never)
        .mockRejectedValueOnce(new Error("DB write error"));

      await executeSyncJob({
        jobId: "job-repat",
        domain: "amcoeur.org",
        mailingList: "amcoeur",
        toAdd: [],
        toRemove: [],
        toRepatriate: ["orphan@example.com", "fail-repat@example.com"],
      });

      expect(Contact.findOneAndUpdate).toHaveBeenCalledWith(
        { email: "orphan@example.com" },
        { $setOnInsert: { email: "orphan@example.com" } },
        { upsert: true, new: true },
      );
      expect(mailingListService.invalidateMailingListCache).not.toHaveBeenCalled();
      expect(jobService.updateSyncJob).toHaveBeenLastCalledWith("job-repat", {
        status: "completed",
        processed: 2,
        added: 0,
        removed: 0,
        repatriated: 1,
        errors: 1,
        failedItems: [
          {
            email: "fail-repat@example.com",
            action: "repatriate",
            reason: "DB write error",
          },
        ],
      });
      expect(jobService.releaseSyncLock).toHaveBeenCalledWith("job-repat");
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
          $set: expect.objectContaining({ unsubscribedAt: expect.any(Date) }),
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

  describe("computeOvhHealthAudit", () => {
    it("cross-references OVH, Contacts, and Unsubscribes with case-insensitive normalization", () => {
      const audit = computeOvhHealthAudit({
        ovhSubscribers: [
          "Synced@Example.com",
          "UNSUB-B@example.com",
          "unsub-a@example.com",
          "ovh-only@example.com",
          "synced@example.com", // duplicate casing
        ],
        contactEmails: [
          "synced@example.com",
          "pending@example.com",
          "unsub-a@example.com",
          "not-an-email",
        ],
        unsubscribedEmails: [" unsub-a@example.com ", "unsub-b@example.com"],
        fetchedAt: "2026-12-18T08:00:00.000Z",
      });

      expect(audit).toEqual({
        ovhCount: 5,
        contactsCount: 4,
        unsubscribesCount: 2,
        unsubscribedInOvh: ["unsub-a@example.com", "unsub-b@example.com"],
        ovhOnlyCount: 1,
        pendingToOvhCount: 1,
        syncedCount: 1,
        fetchedAt: "2026-12-18T08:00:00.000Z",
      });
    });
  });

  describe("getMailingListStats and getOvhHealthAudit", () => {
    it("returns full stats payload including cross-referenced audit", async () => {
      vi.mocked(
        mailingListService.getMailingListSubscribersWithMeta,
      ).mockResolvedValue({
        subscribers: ["ok@example.com", "bad@example.com"],
        fetchedAt: "2026-12-18T08:00:00.000Z",
        fromCache: true,
      });
      vi.mocked(Unsubscribe.find).mockReturnValue({
        select: vi.fn().mockResolvedValue([{ email: "bad@example.com" }]),
      } as never);
      vi.mocked(Contact.find).mockReturnValue({
        select: vi.fn().mockResolvedValue([{ email: "ok@example.com" }]),
      } as never);

      const res = createMockResponse();
      await getMailingListStats({} as Request, res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          audit: expect.objectContaining({
            unsubscribedInOvh: ["bad@example.com"],
            syncedCount: 1,
            ovhOnlyCount: 0,
            pendingToOvhCount: 0,
          }),
        }),
      );
    });

    it("supports forceRefresh on GET /audit", async () => {
      vi.mocked(
        mailingListService.getMailingListSubscribersWithMeta,
      ).mockResolvedValue({
        subscribers: [],
        fetchedAt: "2026-12-18T08:05:00.000Z",
        fromCache: false,
      });
      vi.mocked(Unsubscribe.find).mockReturnValue({
        select: vi.fn().mockResolvedValue([]),
      } as never);
      vi.mocked(Contact.find).mockReturnValue({
        select: vi.fn().mockResolvedValue([]),
      } as never);

      const req = { query: { forceRefresh: "true" } } as unknown as Request;
      const res = createMockResponse();

      await getOvhHealthAudit(req, res);

      expect(
        mailingListService.getMailingListSubscribersWithMeta,
      ).toHaveBeenCalledWith("amcoeur.org", "amcoeur", { forceRefresh: true });
      expect(res.status).toHaveBeenCalledWith(200);
    });
  });

  describe("purgeUnsubscribedFromOvh", () => {
    it("returns 200 with jobId null when no unsubscribed emails exist on OVH", async () => {
      vi.mocked(
        mailingListService.getMailingListSubscribersWithMeta,
      ).mockResolvedValue({
        subscribers: ["clean@example.com"],
        fetchedAt: "2026-12-18T08:05:00.000Z",
        fromCache: false,
      });
      vi.mocked(Unsubscribe.find).mockReturnValue({
        select: vi.fn().mockResolvedValue([{ email: "other@example.com" }]),
      } as never);

      const res = createMockResponse();
      await purgeUnsubscribedFromOvh({} as Request, res);

      expect(
        mailingListService.getMailingListSubscribersWithMeta,
      ).toHaveBeenCalledWith("amcoeur.org", "amcoeur", { forceRefresh: true });
      expect(jobService.acquireSyncLock).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        message: "Aucun désinscrit présent sur OVH",
        jobId: null,
        totalToRemove: 0,
      });
    });

    it("returns 409 Conflict with activeJobId when another sync job holds the lock", async () => {
      vi.mocked(
        mailingListService.getMailingListSubscribersWithMeta,
      ).mockResolvedValue({
        subscribers: ["unsub@example.com"],
        fetchedAt: "2026-12-18T08:05:00.000Z",
        fromCache: false,
      });
      vi.mocked(Unsubscribe.find).mockReturnValue({
        select: vi.fn().mockResolvedValue([{ email: "unsub@example.com" }]),
      } as never);
      vi.mocked(jobService.acquireSyncLock).mockResolvedValue(false);
      vi.mocked(jobService.getActiveSyncJobId).mockResolvedValue("active-sync-9");

      const res = createMockResponse();
      await purgeUnsubscribedFromOvh({} as Request, res);

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith({
        message: "Une synchronisation est déjà en cours",
        activeJobId: "active-sync-9",
      });
    });

    it("acquires lock, creates job, and returns 202 with jobId and totalToRemove", async () => {
      vi.mocked(
        mailingListService.getMailingListSubscribersWithMeta,
      ).mockResolvedValue({
        subscribers: ["Unsub@Example.com", "clean@example.com"],
        fetchedAt: "2026-12-18T08:05:00.000Z",
        fromCache: false,
      });
      vi.mocked(Unsubscribe.find).mockReturnValue({
        select: vi.fn().mockResolvedValue([{ email: "unsub@example.com" }]),
      } as never);
      vi.mocked(jobService.acquireSyncLock).mockResolvedValue(true);
      vi.mocked(jobService.createSyncJob).mockResolvedValue({
        id: "purge-job",
        status: "pending",
        total: 1,
        processed: 0,
        added: 0,
        removed: 0,
        repatriated: 0,
        errors: 0,
        failedItems: [],
        startedAt: new Date(),
        updatedAt: new Date(),
      });
      vi.mocked(mailingListService.removeFromMailingList).mockResolvedValue({
        notFound: false,
      });

      const res = createMockResponse();
      await purgeUnsubscribedFromOvh({} as Request, res);

      expect(jobService.acquireSyncLock).toHaveBeenCalledTimes(1);
      expect(jobService.createSyncJob).toHaveBeenCalledWith(expect.any(String), 1);
      expect(res.status).toHaveBeenCalledWith(202);
      expect(res.json).toHaveBeenCalledWith({
        message: "Purge des désinscrits lancée en arrière-plan",
        jobId: expect.any(String),
        totalToRemove: 1,
      });
    });
  });

  describe("removeSubscriber with addToUnsubscribes=false", () => {
    it("removes from OVH without writing to Unsubscribe when addToUnsubscribes is false", async () => {
      vi.mocked(mailingListService.removeFromMailingList).mockResolvedValue({
        notFound: false,
      });

      const req = {
        params: { email: "Mistake@Example.com" },
        query: { addToUnsubscribes: "false" },
      } as unknown as Request;
      const res = createMockResponse();

      await removeSubscriber(req, res);

      expect(mailingListService.removeFromMailingList).toHaveBeenCalledWith(
        "amcoeur.org",
        "amcoeur",
        "mistake@example.com",
      );
      expect(Unsubscribe.findOneAndUpdate).not.toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
    });
  });

  describe("OVH subscribers explorer helpers & endpoints", () => {
    it("normalizes filter aliases including unsubscribed -> unsubscribed_on_ovh", () => {
      expect(normalizeOvhSubscriberFilter("unsubscribed")).toBe("unsubscribed_on_ovh");
      expect(normalizeOvhSubscriberFilter("unsubscribed_on_ovh")).toBe("unsubscribed_on_ovh");
      expect(normalizeOvhSubscriberFilter("ovh_only")).toBe("ovh_only");
      expect(normalizeOvhSubscriberFilter("synced")).toBe("synced");
      expect(normalizeOvhSubscriberFilter("unknown")).toBe("all");
    });

    it("enriches, deduplicates, counts, and prioritizes unsubscribed_on_ovh then ovh_only then synced", () => {
      const { items, counts } = buildEnrichedOvhSubscribers({
        ovhSubscribers: [
          "synced@example.com",
          "ovh-only@example.com",
          "UNSUB@Example.com",
          "synced@example.com",
        ],
        contacts: [
          {
            _id: "c1",
            email: "synced@example.com",
            firstName: "Alice",
            lastName: "Martin",
          },
          {
            _id: "c2",
            email: "unsub@example.com",
            firstName: "Bob",
            lastName: "Durand",
          },
        ],
        unsubscribedEmails: ["unsub@example.com"],
      });

      expect(counts).toEqual({
        all: 3,
        synced: 1,
        unsubscribed_on_ovh: 1,
        ovh_only: 1,
      });
      expect(items.map((item) => [item.email, item.status])).toEqual([
        ["unsub@example.com", "unsubscribed_on_ovh"],
        ["ovh-only@example.com", "ovh_only"],
        ["synced@example.com", "synced"],
      ]);
      expect(items[2]).toEqual({
        email: "synced@example.com",
        status: "synced",
        contactId: "c1",
        firstName: "Alice",
        lastName: "Martin",
      });
    });

    it("paginates, filters, and searches enriched subscribers by email or local name", async () => {
      vi.mocked(
        mailingListService.getMailingListSubscribersWithMeta,
      ).mockResolvedValue({
        subscribers: [
          "alice@example.com",
          "orphan@example.com",
          "bad@example.com",
        ],
        fetchedAt: "2026-12-18T08:30:00.000Z",
        fromCache: true,
      });
      vi.mocked(Contact.find).mockReturnValue({
        select: vi.fn().mockResolvedValue([
          {
            _id: "c1",
            email: "alice@example.com",
            firstName: "Alice",
            lastName: "Dupont",
          },
        ]),
      } as never);
      vi.mocked(Unsubscribe.find).mockReturnValue({
        select: vi.fn().mockResolvedValue([{ email: "bad@example.com" }]),
      } as never);

      const req = {
        query: {
          page: "1",
          limit: "10",
          filter: "synced",
          search: "dupont",
        },
      } as unknown as Request;
      const res = createMockResponse();

      await getOvhSubscribers(req, res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        data: [
          {
            email: "alice@example.com",
            status: "synced",
            contactId: "c1",
            firstName: "Alice",
            lastName: "Dupont",
          },
        ],
        counts: {
          all: 3,
          synced: 1,
          unsubscribed_on_ovh: 1,
          ovh_only: 1,
        },
        fetchedAt: "2026-12-18T08:30:00.000Z",
        pagination: {
          total: 1,
          page: 1,
          limit: 10,
          pages: 1,
        },
      });
    });

    it("blocks addOvhSubscriber with 409 EMAIL_UNSUBSCRIBED when email is blacklisted", async () => {
      const unsubDate = new Date("2026-10-15T10:00:00.000Z");
      vi.mocked(Unsubscribe.findOne).mockResolvedValue({
        email: "blocked@example.com",
        unsubscribedAt: unsubDate,
      } as never);

      const req = {
        body: { email: "Blocked@Example.com" },
      } as unknown as Request;
      const res = createMockResponse();

      await addOvhSubscriber(req, res);

      expect(res.status).toHaveBeenCalledWith(409);
      expect(res.json).toHaveBeenCalledWith({
        code: "EMAIL_UNSUBSCRIBED",
        message: "Cet email figure dans la liste noire des désinscrits.",
        unsubscribedAt: unsubDate.toISOString(),
      });
      expect(
        mailingListService.addSubscriberToMailingList,
      ).not.toHaveBeenCalled();
    });

    it("removes email from Unsubscribe and adds to OVH when allowUnsubscribedOverride is true", async () => {
      vi.mocked(Unsubscribe.findOne).mockResolvedValue({
        email: "blocked@example.com",
        unsubscribedAt: new Date("2026-10-15T10:00:00.000Z"),
      } as never);
      vi.mocked(Unsubscribe.deleteOne).mockResolvedValue({
        deletedCount: 1,
      } as never);
      vi.mocked(
        mailingListService.addSubscriberToMailingList,
      ).mockResolvedValue({ alreadyPresent: false });

      const req = {
        body: {
          email: "Blocked@Example.com",
          allowUnsubscribedOverride: true,
        },
      } as unknown as Request;
      const res = createMockResponse();

      await addOvhSubscriber(req, res);

      expect(Unsubscribe.deleteOne).toHaveBeenCalledWith({
        email: "blocked@example.com",
      });
      expect(mailingListService.addSubscriberToMailingList).toHaveBeenCalledWith(
        "amcoeur.org",
        "amcoeur",
        "blocked@example.com",
      );
      expect(res.status).toHaveBeenCalledWith(201);
    });

    it("bulk-removes subscribers, tracks failures, invalidates cache once, and respects addToUnsubscribes", async () => {
      vi.mocked(mailingListService.removeFromMailingList)
        .mockResolvedValueOnce({ notFound: false })
        .mockRejectedValueOnce(
          new mailingListService.OvhApiError("OVH timeout", 504),
        );

      const req = {
        body: {
          emails: ["ok@example.com", "fail@example.com"],
          addToUnsubscribes: false,
        },
      } as unknown as Request;
      const res = createMockResponse();

      await bulkRemoveOvhSubscribers(req, res);

      expect(mailingListService.removeFromMailingList).toHaveBeenCalledWith(
        "amcoeur.org",
        "amcoeur",
        "ok@example.com",
        { invalidateCache: false },
      );
      expect(Unsubscribe.findOneAndUpdate).not.toHaveBeenCalled();
      expect(
        mailingListService.invalidateMailingListCache,
      ).toHaveBeenCalledTimes(1);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        message: "Suppression en lot terminée",
        removedCount: 1,
        blacklistedCount: 0,
        failed: [{ email: "fail@example.com", reason: "OVH timeout" }],
      });
    });

    it("repatriates ovh_only emails while skipping existing, blacklisted, and invalid entries", async () => {
      vi.mocked(Unsubscribe.find).mockReturnValue({
        select: vi.fn().mockResolvedValue([{ email: "unsub@example.com" }]),
      } as never);
      vi.mocked(Contact.find).mockReturnValue({
        select: vi.fn().mockResolvedValue([{ email: "existing@example.com" }]),
      } as never);
      vi.mocked(Contact.findOneAndUpdate).mockResolvedValue({} as never);

      const req = {
        body: {
          emails: [
            "orphan@example.com",
            "existing@example.com",
            "unsub@example.com",
            "not-an-email",
          ],
        },
      } as unknown as Request;
      const res = createMockResponse();

      await repatriateOvhSubscribers(req, res);

      expect(Contact.findOneAndUpdate).toHaveBeenCalledTimes(1);
      expect(Contact.findOneAndUpdate).toHaveBeenCalledWith(
        { email: "orphan@example.com" },
        { $setOnInsert: { email: "orphan@example.com" } },
        { upsert: true, new: true },
      );
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        message: "Rapatriement terminé",
        importedCount: 1,
        skippedExistingCount: 1,
        skippedUnsubscribedCount: 1,
        invalidCount: 1,
      });
    });

    it("exports filtered OVH CSV when filter query param is supplied", async () => {
      vi.mocked(
        mailingListService.getMailingListSubscribersWithMeta,
      ).mockResolvedValue({
        subscribers: ["synced@example.com", "orphan@example.com"],
        fetchedAt: "2026-12-18T08:30:00.000Z",
        fromCache: true,
      });
      vi.mocked(Contact.find).mockReturnValue({
        select: vi.fn().mockResolvedValue([{ email: "synced@example.com" }]),
      } as never);
      vi.mocked(Unsubscribe.find).mockReturnValue({
        select: vi.fn().mockResolvedValue([]),
      } as never);

      const req = {
        query: { filter: "ovh_only" },
      } as unknown as Request;
      const res = createMockResponse();

      await exportOVHList(req, res);

      expect(res.status).toHaveBeenCalledWith(200);
      const sentCsv = vi.mocked(res.send).mock.calls[0]?.[0] as string;
      expect(sentCsv).toContain("orphan@example.com");
      expect(sentCsv).not.toContain("synced@example.com");
    });
  });

  describe("unsubscribes blacklist management endpoints", () => {
    it("enriches unsubscribes with OVH presence and sorts OVH anomalies first", () => {
      const { items, counts } = buildEnrichedUnsubscribes({
        unsubscribes: [
          {
            email: "clean@example.com",
            unsubscribedAt: new Date("2026-12-10T10:00:00.000Z"),
          },
          {
            email: "Anomaly@Example.com",
            unsubscribedAt: new Date("2026-11-01T10:00:00.000Z"),
          },
        ],
        ovhSubscribers: ["anomaly@example.com", "other@example.com"],
      });

      expect(counts).toEqual({ all: 2, presentOnOvh: 1 });
      expect(items).toEqual([
        {
          email: "anomaly@example.com",
          unsubscribedAt: "2026-11-01T10:00:00.000Z",
          isPresentOnOvh: true,
        },
        {
          email: "clean@example.com",
          unsubscribedAt: "2026-12-10T10:00:00.000Z",
          isPresentOnOvh: false,
        },
      ]);
    });

    it("filters unsubscribes by onlyPresentOnOvh and search", async () => {
      vi.mocked(Unsubscribe.find).mockReturnValue({
        sort: vi.fn().mockResolvedValue([
          {
            email: "anomaly@example.com",
            unsubscribedAt: new Date("2026-11-01T10:00:00.000Z"),
          },
          {
            email: "clean@example.com",
            unsubscribedAt: new Date("2026-12-01T10:00:00.000Z"),
          },
        ]),
      } as never);
      vi.mocked(
        mailingListService.getMailingListSubscribersWithMeta,
      ).mockResolvedValue({
        subscribers: ["anomaly@example.com"],
        fetchedAt: "2026-12-18T09:00:00.000Z",
        fromCache: true,
      });

      const req = {
        query: {
          page: "1",
          limit: "25",
          onlyPresentOnOvh: "true",
          search: "anom",
        },
      } as unknown as Request;
      const res = createMockResponse();

      await getUnsubscribes(req, res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        data: [
          {
            email: "anomaly@example.com",
            unsubscribedAt: "2026-11-01T10:00:00.000Z",
            isPresentOnOvh: true,
          },
        ],
        counts: { all: 2, presentOnOvh: 1 },
        fetchedAt: "2026-12-18T09:00:00.000Z",
        pagination: { total: 1, page: 1, limit: 25, pages: 1 },
      });
    });

    it("manually adds an email to Unsubscribes and immediately removes it from OVH", async () => {
      vi.mocked(Unsubscribe.findOne).mockResolvedValue(null as never);
      vi.mocked(Unsubscribe.findOneAndUpdate).mockResolvedValue({} as never);
      vi.mocked(mailingListService.removeFromMailingList).mockResolvedValue({
        notFound: false,
      });

      const req = {
        body: { email: " OptOut@Example.COM " },
      } as unknown as Request;
      const res = createMockResponse();

      await addUnsubscribe(req, res);

      expect(Unsubscribe.findOneAndUpdate).toHaveBeenCalledWith(
        { email: "optout@example.com" },
        expect.objectContaining({
          $setOnInsert: expect.objectContaining({
            email: "optout@example.com",
            unsubscribedAt: expect.any(Date),
          }),
        }),
        { upsert: true },
      );
      expect(mailingListService.removeFromMailingList).toHaveBeenCalledWith(
        "amcoeur.org",
        "amcoeur",
        "optout@example.com",
      );
      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith({
        message: "Email ajouté à la liste noire des désinscrits",
        email: "optout@example.com",
        alreadyUnsubscribed: false,
        removedFromOvh: true,
      });
    });

    it("removes an email from Unsubscribes and returns 404 if not found", async () => {
      vi.mocked(Unsubscribe.deleteOne)
        .mockResolvedValueOnce({ deletedCount: 1 } as never)
        .mockResolvedValueOnce({ deletedCount: 0 } as never);

      const reqOk = {
        params: { email: "User+Tag@Example.COM" },
      } as unknown as Request;
      const resOk = createMockResponse();
      await removeUnsubscribe(reqOk, resOk);

      expect(Unsubscribe.deleteOne).toHaveBeenCalledWith({
        email: "user+tag@example.com",
      });
      expect(resOk.status).toHaveBeenCalledWith(200);

      const reqMissing = {
        params: { email: "missing@example.com" },
      } as unknown as Request;
      const resMissing = createMockResponse();
      await removeUnsubscribe(reqMissing, resMissing);

      expect(resMissing.status).toHaveBeenCalledWith(404);
    });
  });

  describe("computeSyncPlan", () => {
    it("categorizes and sorts all nominative sync buckets with deduplication", () => {
      const plan = computeSyncPlan({
        contactEmails: [
          "ToAdd-B@example.com",
          "toadd-a@example.com",
          "synced@example.com",
          "unsub@example.com",
          "invalid-email",
          "toadd-a@example.com",
        ],
        unsubscribedEmails: ["UNSUB@example.com", "unsub-ovh@example.com"],
        ovhSubscribers: [
          "synced@example.com",
          "unsub-ovh@example.com",
          "ovh-only-b@example.com",
          "ovh-only-a@example.com",
        ],
      });

      expect(plan.summary).toEqual({
        toAddCount: 2,
        toRemoveCount: 1,
        ovhOnlyCount: 2,
        ignoredUnsubscribedCount: 1,
        invalidLocalContactsCount: 1,
        alreadyInOvhCount: 1,
      });
      expect(plan.buckets).toEqual({
        toAdd: ["toadd-a@example.com", "toadd-b@example.com"],
        unsubscribedToRemove: ["unsub-ovh@example.com"],
        ovhOnly: ["ovh-only-a@example.com", "ovh-only-b@example.com"],
        ignoredUnsubscribed: ["unsub@example.com"],
        invalidLocalContacts: ["invalid-email"],
      });
    });
  });

  describe("buildCampaignUnsubscriptionUrl", () => {
    it("returns clean /unsubscribe URL for production broadcasts without targetEmail", () => {
      expect(buildCampaignUnsubscriptionUrl(undefined)).toBe(
        "https://amcoeur.org/unsubscribe",
      );
      expect(buildCampaignUnsubscriptionUrl("")).toBe(
        "https://amcoeur.org/unsubscribe",
      );
      expect(buildCampaignUnsubscriptionUrl("   ")).toBe(
        "https://amcoeur.org/unsubscribe",
      );
    });

    it("appends encoded email query parameter for targeted test campaigns", () => {
      expect(buildCampaignUnsubscriptionUrl("test+user@example.com")).toBe(
        "https://amcoeur.org/unsubscribe?email=test%2Buser%40example.com",
      );
    });
  });

  describe("sendCampaign", () => {
    beforeEach(() => {
      process.env.NEWSLETTER_TARGET_EMAIL = "amcoeur@amcoeur.org";
      process.env.API_URL = "https://api.amcoeur.org";
      process.env.CONTACT_EMAIL = "contact@amcoeur.org";
      vi.mocked(storageService.buildEmailAssetBaseUrl).mockReturnValue(
        "https://api.amcoeur.org",
      );
      vi.mocked(storageService.getPublicImageBaseUrl).mockReturnValue(null);
      vi.mocked(storageService.isS3StorageEnabled).mockReturnValue(false);
      vi.mocked(storageService.deleteStoredImage).mockResolvedValue(undefined);
      vi.mocked(storageService.ensurePublicAssetUploaded).mockResolvedValue(
        true,
      );
      vi.mocked(emailGeneratorService.generateEmailHtml).mockResolvedValue(
        "<html><body>Newsletter</body></html>",
      );
      vi.mocked(emailGeneratorService.generateEmailText).mockResolvedValue(
        "Newsletter",
      );
      vi.mocked(mailService.sendEmail).mockResolvedValue(undefined);
    });

    const buildMemoryImageFile = (name = "photo.jpg") =>
      ({
        originalname: name,
        buffer: Buffer.from("fake-image"),
        mimetype: "image/jpeg",
      }) as Express.Multer.File;

    it("returns 400 for malformed JSON without sending email", async () => {
      const req = {
        body: { campaign: "{invalid-json" },
        files: [buildMemoryImageFile()],
      } as unknown as Request;
      const res = createMockResponse();

      await sendCampaign(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mailService.sendEmail).not.toHaveBeenCalled();
    });

    it("returns 400 when campaign fails Zod validation without sending email", async () => {
      const req = {
        body: {
          campaign: JSON.stringify({
            subject: "",
            targetEmail: "not-an-email",
            blocks: [],
          }),
        },
        files: [buildMemoryImageFile()],
      } as unknown as Request;
      const res = createMockResponse();

      await sendCampaign(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mailService.sendEmail).not.toHaveBeenCalled();
    });

    it("sends production campaign with clean unsubscribe URL, List-Unsubscribe header, replyTo, and no phantom CID attachment", async () => {
      const req = {
        body: {
          campaign: JSON.stringify({
            subject: "Actualités d'Amcoeur",
            targetEmail: "",
            blocks: [{ type: EmailBlockType.TITLE, content: "Bonjour" }],
          }),
        },
        files: [],
      } as unknown as Request;
      const res = createMockResponse();

      await sendCampaign(req, res);

      expect(emailGeneratorService.generateEmailHtml).toHaveBeenCalledWith(
        [{ type: EmailBlockType.TITLE, content: "Bonjour" }],
        "Actualités d'Amcoeur",
        "https://api.amcoeur.org",
        "https://amcoeur.org/unsubscribe",
        "contact@amcoeur.org",
      );
      expect(emailGeneratorService.generateEmailText).toHaveBeenCalledWith(
        [{ type: EmailBlockType.TITLE, content: "Bonjour" }],
        "Actualités d'Amcoeur",
        "https://amcoeur.org/unsubscribe",
        "contact@amcoeur.org",
      );

      expect(mailService.sendEmail).toHaveBeenCalledTimes(1);
      const sentPayload = vi.mocked(mailService.sendEmail).mock.calls[0]?.[0];
      expect(sentPayload).toEqual({
        senderAccount: "newsletter",
        to: "amcoeur@amcoeur.org",
        replyTo: "contact@amcoeur.org",
        subject: "Actualités d'Amcoeur",
        html: "<html><body>Newsletter</body></html>",
        text: "Newsletter",
        headers: {
          "List-Unsubscribe": "<https://amcoeur.org/unsubscribe>",
        },
      });
      expect(sentPayload?.attachments).toBeUndefined();
      expect(res.status).toHaveBeenCalledWith(200);
    });

    it("uses S3_PUBLIC_BASE_URL for email layout and ensures static logo upload in S3 mode", async () => {
      vi.mocked(storageService.buildEmailAssetBaseUrl).mockReturnValue(
        "https://amcoeur-images.t3.tigrisfiles.io",
      );
      vi.mocked(storageService.getPublicImageBaseUrl).mockReturnValue(
        "https://amcoeur-images.t3.tigrisfiles.io",
      );
      vi.mocked(storageService.isS3StorageEnabled).mockReturnValue(true);

      const req = {
        body: {
          campaign: JSON.stringify({
            subject: "Newsletter CDN",
            targetEmail: "tester@example.com",
            blocks: [{ type: EmailBlockType.TITLE, content: "Bonjour" }],
          }),
        },
        files: [],
      } as unknown as Request;
      const res = createMockResponse();

      await sendCampaign(req, res);

      expect(storageService.ensurePublicAssetUploaded).toHaveBeenCalledWith(
        "assets/amcoeur_logo.jpg",
        expect.stringMatching(/apps\/server\/assets\/amcoeur_logo\.jpg$/),
      );
      expect(emailGeneratorService.generateEmailHtml).toHaveBeenCalledWith(
        [{ type: EmailBlockType.TITLE, content: "Bonjour" }],
        "Newsletter CDN",
        "https://amcoeur-images.t3.tigrisfiles.io",
        "https://amcoeur.org/unsubscribe?email=tester%40example.com",
        "contact@amcoeur.org",
      );
      expect(res.status).toHaveBeenCalledWith(200);
    });

    it("cleans up newly uploaded campaign images if image processing or sendEmail fails", async () => {
      vi.mocked(imageProcessingService.processEmailImage)
        .mockResolvedValueOnce({
          url: "https://amcoeur-images.t3.tigrisfiles.io/processed_email_1.jpg",
          key: "processed_email_1.jpg",
        })
        .mockRejectedValueOnce(new Error("Corrupt image"));

      const req = {
        body: {
          campaign: JSON.stringify({
            subject: "Photos",
            blocks: [
              {
                type: EmailBlockType.IMAGE,
                images: [{ caption: "One" }, { caption: "Two" }],
              },
            ],
          }),
          fileSlots: JSON.stringify(["0.0", "0.1"]),
        },
        files: [buildMemoryImageFile("one.jpg"), buildMemoryImageFile("two.jpg")],
      } as unknown as Request;
      const res = createMockResponse();

      await sendCampaign(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(mailService.sendEmail).not.toHaveBeenCalled();
      expect(storageService.deleteStoredImage).toHaveBeenCalledTimes(1);
      expect(storageService.deleteStoredImage).toHaveBeenCalledWith(
        "processed_email_1.jpg",
      );
    });

    it("cleans up processed campaign images and avoids saving dead URLs when sendEmail fails", async () => {
      vi.mocked(imageProcessingService.processEmailImage).mockResolvedValueOnce({
        url: "https://amcoeur-images.t3.tigrisfiles.io/processed_email_orphan.jpg",
        key: "processed_email_orphan.jpg",
      });
      vi.mocked(mailService.sendEmail).mockRejectedValueOnce(
        new Error("SMTP failure"),
      );
      vi.mocked(Campaign.create).mockResolvedValueOnce({ _id: "fail-1" } as never);

      const req = {
        body: {
          campaign: JSON.stringify({
            subject: "Photos failed send",
            targetEmail: "tester@example.com",
            blocks: [
              {
                type: EmailBlockType.IMAGE,
                images: [
                  {
                    url: "blob:http://localhost/tmp",
                    displaySize: "full",
                    caption: "One",
                  },
                ],
              },
            ],
          }),
          fileSlots: JSON.stringify(["0.0"]),
        },
        files: [buildMemoryImageFile("one.jpg")],
      } as unknown as Request;
      const res = createMockResponse();

      await sendCampaign(req, res);

      expect(res.status).toHaveBeenCalledWith(500);
      expect(imageProcessingService.processEmailImage).toHaveBeenCalledWith(
        expect.objectContaining({ originalname: "one.jpg" }),
        1200,
      );
      expect(storageService.deleteStoredImage).toHaveBeenCalledWith(
        "processed_email_orphan.jpg",
      );
      expect(Campaign.create).toHaveBeenCalledWith(
        expect.objectContaining({
          status: "failed",
          blocks: [
            {
              type: EmailBlockType.IMAGE,
              images: [
                {
                  aspectRatio: "auto",
                  displaySize: "full",
                  caption: "One",
                },
              ],
            },
          ],
        }),
      );
    });

    it("assigns uploaded files to their explicit image slots when mixing reused URLs and new uploads", async () => {
      vi.mocked(imageProcessingService.processEmailImage).mockResolvedValueOnce({
        url: "https://api.amcoeur.org/images/processed_new.jpg",
        key: "processed_new.jpg",
      });

      const req = {
        body: {
          campaign: JSON.stringify({
            subject: "Campagne dupliquée",
            targetEmail: "tester@example.com",
            blocks: [
              { type: EmailBlockType.TITLE, content: "Bonjour" },
              {
                type: EmailBlockType.IMAGE,
                images: [
                  {
                    url: "https://api.amcoeur.org/images/existing_1.jpg",
                    caption: "Conservée",
                  },
                  {
                    url: "blob:http://localhost:3002/preview",
                    caption: "Nouvelle",
                  },
                ],
              },
            ],
          }),
          fileSlots: JSON.stringify(["1.1"]),
        },
        files: [buildMemoryImageFile("new.jpg")],
      } as unknown as Request;
      const res = createMockResponse();

      await sendCampaign(req, res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(imageProcessingService.processEmailImage).toHaveBeenCalledTimes(1);
      expect(imageProcessingService.processEmailImage).toHaveBeenCalledWith(
        expect.objectContaining({ originalname: "new.jpg" }),
        600,
      );
      expect(emailGeneratorService.generateEmailHtml).toHaveBeenCalledWith(
        [
          { type: EmailBlockType.TITLE, content: "Bonjour" },
          {
            type: EmailBlockType.IMAGE,
            images: [
              expect.objectContaining({
                url: "https://api.amcoeur.org/images/existing_1.jpg",
                caption: "Conservée",
              }),
              expect.objectContaining({
                url: "https://api.amcoeur.org/images/processed_new.jpg",
                caption: "Nouvelle",
              }),
            ],
          },
        ],
        "Campagne dupliquée",
        "https://api.amcoeur.org",
        "https://amcoeur.org/unsubscribe?email=tester%40example.com",
        "contact@amcoeur.org",
      );
    });

    it("returns 400 when fileSlots is missing, duplicated, or out of range", async () => {
      const dummyFile = buildMemoryImageFile();

      expect(resolveCampaignFileSlots(undefined, [dummyFile])).toBeNull();
      expect(
        resolveCampaignFileSlots(JSON.stringify(["0.0", "0.0"]), [
          dummyFile,
          dummyFile,
        ]),
      ).toBeNull();

      // Missing fileSlots with uploaded file
      const missingRes = createMockResponse();
      await sendCampaign(
        {
          body: {
            campaign: JSON.stringify({
              subject: "Photos",
              blocks: [{ type: EmailBlockType.IMAGE, images: [{ caption: "One" }] }],
            }),
          },
          files: [dummyFile],
        } as unknown as Request,
        missingRes,
      );

      expect(missingRes.status).toHaveBeenCalledWith(400);
      expect(mailService.sendEmail).not.toHaveBeenCalled();
      expect(Campaign.create).not.toHaveBeenCalled();

      // Out-of-range image index (0.5)
      const outOfRangeRes = createMockResponse();
      await sendCampaign(
        {
          body: {
            campaign: JSON.stringify({
              subject: "Photos",
              blocks: [{ type: EmailBlockType.IMAGE, images: [{ caption: "One" }] }],
            }),
            fileSlots: JSON.stringify(["0.5"]),
          },
          files: [dummyFile],
        } as unknown as Request,
        outOfRangeRes,
      );

      expect(outOfRangeRes.status).toHaveBeenCalledWith(400);
      expect(mailingListService.getMailingListSubscribers).not.toHaveBeenCalled();

      // Slot pointing to a TITLE block
      const wrongTypeRes = createMockResponse();
      await sendCampaign(
        {
          body: {
            campaign: JSON.stringify({
              subject: "Title",
              blocks: [{ type: EmailBlockType.TITLE, content: "Bonjour" }],
            }),
            fileSlots: JSON.stringify(["0.0"]),
          },
          files: [dummyFile],
        } as unknown as Request,
        wrongTypeRes,
      );

      expect(wrongTypeRes.status).toHaveBeenCalledWith(400);
      expect(mailService.sendEmail).not.toHaveBeenCalled();
    });
  });

  describe("campaign history", () => {
    beforeEach(() => {
      process.env.NEWSLETTER_TARGET_EMAIL = "amcoeur@amcoeur.org";
      process.env.CONTACT_EMAIL = "contact@amcoeur.org";
      vi.mocked(emailGeneratorService.generateEmailHtml).mockResolvedValue("<p>html</p>");
      vi.mocked(emailGeneratorService.generateEmailText).mockResolvedValue("text");
      vi.mocked(mailService.sendEmail).mockResolvedValue(undefined);
      vi.mocked(Campaign.create).mockResolvedValue({ _id: "campaign-1" } as never);
    });

    const buildReq = (campaign: unknown) =>
      ({ body: { campaign: JSON.stringify(campaign) }, files: [] }) as unknown as Request;

    it("records a successful test campaign with isTest and a single recipient", async () => {
      const res = createMockResponse();
      res.locals = { user: { email: "admin@amcoeur.org" } } as never;

      await sendCampaign(
        buildReq({
          subject: "Test",
          targetEmail: "tester@example.com",
          blocks: [{ type: EmailBlockType.TITLE, content: "Hello" }],
        }),
        res,
      );

      expect(Campaign.create).toHaveBeenCalledWith(
        expect.objectContaining({
          subject: "Test",
          target: "tester@example.com",
          isTest: true,
          status: "sent",
          recipientCountSnapshot: 1,
          sentBy: "admin@amcoeur.org",
        }),
      );
      expect(res.json).toHaveBeenCalledWith({
        message: "Campagne envoyée avec succès",
        target: "tester@example.com",
        isTest: true,
        campaignId: "campaign-1",
      });
    });

    it("records a broadcast campaign with the OVH subscriber count snapshot", async () => {
      vi.mocked(mailingListService.getMailingListSubscribers).mockResolvedValue([
        "a@example.com",
        "b@example.com",
      ]);
      const res = createMockResponse();

      await sendCampaign(
        buildReq({
          subject: "News",
          blocks: [{ type: EmailBlockType.TEXT, content: "Body" }],
        }),
        res,
      );

      expect(Campaign.create).toHaveBeenCalledWith(
        expect.objectContaining({
          target: "amcoeur@amcoeur.org",
          isTest: false,
          status: "sent",
          recipientCountSnapshot: 2,
        }),
      );
    });

    it("records a failed attempt with its error message and returns the reason", async () => {
      vi.mocked(mailService.sendEmail).mockRejectedValue(new Error("SMTP down"));
      const res = createMockResponse();

      await sendCampaign(
        buildReq({
          subject: "Boom",
          targetEmail: "tester@example.com",
          blocks: [{ type: EmailBlockType.TITLE, content: "Hello" }],
        }),
        res,
      );

      expect(Campaign.create).toHaveBeenCalledWith(
        expect.objectContaining({
          subject: "Boom",
          status: "failed",
          errorMessage: "SMTP down",
        }),
      );
      expect(res.status).toHaveBeenCalledWith(500);
      expect(res.json).toHaveBeenCalledWith({
        message: expect.stringContaining("SMTP down"),
      });
    });

    it("does not record history for invalid payloads", async () => {
      const res = createMockResponse();

      await sendCampaign(buildReq({ subject: "", blocks: [] }), res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(Campaign.create).not.toHaveBeenCalled();
    });

    it("strips blob URLs and File data from stored block snapshots", () => {
      const snapshots = toCampaignBlockSnapshots([
        {
          type: EmailBlockType.IMAGE,
          images: [
            { url: "blob:http://localhost/abc", aspectRatio: "auto", maxHeight: 300 },
            { url: "https://api.amcoeur.org/images/a.jpg", aspectRatio: "auto", maxHeight: 200, caption: "Cat" },
          ],
        },
      ] as never);

      expect(snapshots).toEqual([
        {
          type: EmailBlockType.IMAGE,
          images: [
            { aspectRatio: "auto", maxHeight: 300 },
            { url: "https://api.amcoeur.org/images/a.jpg", aspectRatio: "auto", maxHeight: 200, caption: "Cat" },
          ],
        },
      ]);
    });

    it("preserves CTA button blocks in snapshots and sends campaigns with button blocks", async () => {
      const snapshots = toCampaignBlockSnapshots([
        {
          type: EmailBlockType.BUTTON,
          label: "Faire un don",
          url: "https://amcoeur.org/don",
          variant: "primary",
          align: "center",
        },
      ] as never);

      expect(snapshots).toEqual([
        {
          type: EmailBlockType.BUTTON,
          label: "Faire un don",
          url: "https://amcoeur.org/don",
          variant: "primary",
          align: "center",
        },
      ]);

      const res = createMockResponse();
      await sendCampaign(
        buildReq({
          subject: "Appel aux dons",
          targetEmail: "tester@example.com",
          blocks: [
            {
              type: EmailBlockType.BUTTON,
              label: "Faire un don",
              url: "https://amcoeur.org/don",
              variant: "primary",
              align: "center",
            },
          ],
        }),
        res,
      );

      expect(emailGeneratorService.generateEmailHtml).toHaveBeenCalledWith(
        [
          {
            type: EmailBlockType.BUTTON,
            label: "Faire un don",
            url: "https://amcoeur.org/don",
            variant: "primary",
            align: "center",
          },
        ],
        "Appel aux dons",
        "https://api.amcoeur.org",
        expect.stringContaining("unsubscribe"),
        "contact@amcoeur.org",
      );
      expect(Campaign.create).toHaveBeenCalledWith(
        expect.objectContaining({
          blocks: snapshots,
        }),
      );
    });

    it("forwards and persists optional preheader in sent campaigns and campaign history", async () => {
      const res = createMockResponse();

      await sendCampaign(
        buildReq({
          subject: "Loto de printemps",
          preheader: "Venez tenter votre chance samedi dès 19h au profit des animaux !",
          targetEmail: "tester@example.com",
          blocks: [{ type: EmailBlockType.TITLE, content: "Grand Loto" }],
        }),
        res,
      );

      expect(emailGeneratorService.generateEmailHtml).toHaveBeenCalledWith(
        [{ type: EmailBlockType.TITLE, content: "Grand Loto" }],
        "Loto de printemps",
        "https://api.amcoeur.org",
        expect.stringContaining("unsubscribe"),
        "contact@amcoeur.org",
        "Venez tenter votre chance samedi dès 19h au profit des animaux !",
      );
      expect(emailGeneratorService.generateEmailText).toHaveBeenCalledWith(
        [{ type: EmailBlockType.TITLE, content: "Grand Loto" }],
        "Loto de printemps",
        expect.stringContaining("unsubscribe"),
        "contact@amcoeur.org",
        "Venez tenter votre chance samedi dès 19h au profit des animaux !",
      );
      expect(Campaign.create).toHaveBeenCalledWith(
        expect.objectContaining({
          subject: "Loto de printemps",
          preheader: "Venez tenter votre chance samedi dès 19h au profit des animaux !",
        }),
      );
    });

    it("paginates campaigns newest first", async () => {
      vi.mocked(Campaign.countDocuments).mockResolvedValue(25 as never);
      const limit = vi.fn().mockResolvedValue([
        {
          _id: "c1",
          subject: "Hello",
          blocks: [],
          target: "amcoeur@amcoeur.org",
          isTest: false,
          status: "sent",
          recipientCountSnapshot: 10,
          sentBy: "admin@amcoeur.org",
          sentAt: new Date("2026-12-01T10:00:00.000Z"),
        },
        {
          _id: "c2",
          subject: "Newsletter",
          preheader: "Résumé du mois au refuge",
          blocks: [],
          target: "amcoeur@amcoeur.org",
          isTest: false,
          status: "sent",
          recipientCountSnapshot: 10,
          sentBy: "admin@amcoeur.org",
          sentAt: new Date("2026-11-01T10:00:00.000Z"),
        },
      ]);
      const skip = vi.fn().mockReturnValue({ limit });
      const sort = vi.fn().mockReturnValue({ skip });
      vi.mocked(Campaign.find).mockReturnValue({ sort } as never);

      const res = createMockResponse();
      await getCampaigns({ query: { page: "2", limit: "10" } } as unknown as Request, res);

      expect(sort).toHaveBeenCalledWith({ sentAt: -1 });
      expect(skip).toHaveBeenCalledWith(10);
      expect(limit).toHaveBeenCalledWith(10);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        data: [
          expect.objectContaining({
            _id: "c1",
            subject: "Hello",
            status: "sent",
            sentAt: "2026-12-01T10:00:00.000Z",
          }),
          expect.objectContaining({
            _id: "c2",
            subject: "Newsletter",
            preheader: "Résumé du mois au refuge",
            status: "sent",
            sentAt: "2026-11-01T10:00:00.000Z",
          }),
        ],
        pagination: { total: 25, page: 2, limit: 10, pages: 3 },
      });
    });
  });

  describe("accented / non-ASCII email handling (AMC-39)", () => {
    it("excludes accented local emails from pendingToOvhCount and places them in invalidLocalContacts", () => {
      const audit = computeOvhHealthAudit({
        ovhSubscribers: [],
        contactEmails: ["valid@example.com", "mylène.dori2@orange.fr"],
        unsubscribedEmails: [],
        fetchedAt: "2026-12-18T22:00:00.000Z",
      });

      expect(audit.pendingToOvhCount).toBe(1);

      const preview = computeSyncPlan({
        ovhSubscribers: [],
        contactEmails: ["valid@example.com", "mylène.dori2@orange.fr"],
        unsubscribedEmails: [],
      });

      expect(preview.buckets.toAdd).toEqual(["valid@example.com"]);
      expect(preview.buckets.invalidLocalContacts).toEqual([
        "mylène.dori2@orange.fr",
      ]);
      expect(preview.summary.invalidLocalContactsCount).toBe(1);
    });

    it("allows blacklisting legacy accented emails via addUnsubscribe without 400", async () => {
      vi.mocked(Unsubscribe.findOne).mockResolvedValue(null as never);
      vi.mocked(Unsubscribe.findOneAndUpdate).mockResolvedValue({} as never);
      vi.mocked(mailingListService.removeFromMailingList).mockResolvedValue({
        notFound: true,
      });

      const req = {
        body: { email: "mylène.dori2@orange.fr" },
      } as unknown as Request;
      const res = createMockResponse();

      await addUnsubscribe(req, res);

      expect(res.status).toHaveBeenCalledWith(201);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          email: "mylène.dori2@orange.fr",
          alreadyUnsubscribed: false,
        }),
      );
    });
  });
});
