import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  addSubscriberToMailingList,
  getMailingListCacheKey,
  getMailingListSubscribers,
  getMailingListSubscribersWithMeta,
  invalidateMailingListCache,
  OvhApiError,
  removeFromMailingList,
  resetOvhClient,
} from "../mailingListService.js";
import * as redisService from "../redisService.js";

const { mockOvhRequest } = vi.hoisted(() => ({
  mockOvhRequest: vi.fn(),
}));

vi.mock("@ovhcloud/node-ovh", () => ({
  default: vi.fn(() => ({
    request: mockOvhRequest,
  })),
}));

vi.mock("../redisService.js", () => ({
  getCache: vi.fn(),
  setCache: vi.fn(),
  invalidateCache: vi.fn(),
}));

vi.mock("../../utils/logger.js", () => ({
  logger: {
    info: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

describe("mailingListService", () => {
  const domain = "amcoeur.org";
  const list = "amcoeur";
  const cacheKey = getMailingListCacheKey(domain, list);

  beforeEach(() => {
    vi.clearAllMocks();
    resetOvhClient();
  });

  describe("getMailingListSubscribersWithMeta", () => {
    it("returns cached subscribers and fetchedAt without calling OVH", async () => {
      vi.mocked(redisService.getCache).mockResolvedValue({
        subscribers: ["a@example.com", "b@example.com"],
        fetchedAt: "2026-12-12T10:00:00.000Z",
      });

      const result = await getMailingListSubscribersWithMeta(domain, list);

      expect(result).toEqual({
        subscribers: ["a@example.com", "b@example.com"],
        fetchedAt: "2026-12-12T10:00:00.000Z",
        fromCache: true,
      });
      expect(mockOvhRequest).not.toHaveBeenCalled();
    });

    it("supports legacy string[] cache format cleanly", async () => {
      vi.mocked(redisService.getCache).mockResolvedValue(["legacy@example.com"]);

      const result = await getMailingListSubscribersWithMeta(domain, list);

      expect(result.subscribers).toEqual(["legacy@example.com"]);
      expect(result.fromCache).toBe(true);
      expect(result.fetchedAt).toBe(new Date(0).toISOString());
      expect(mockOvhRequest).not.toHaveBeenCalled();
    });

    it("bypasses Redis cache when forceRefresh is true and stores fetchedAt", async () => {
      mockOvhRequest.mockImplementation(
        (_method, _path, _params, cb: (err: unknown, data: unknown) => void) => {
          cb(null, ["fresh@example.com"]);
        },
      );

      const result = await getMailingListSubscribersWithMeta(domain, list, {
        forceRefresh: true,
      });

      expect(redisService.getCache).not.toHaveBeenCalled();
      expect(mockOvhRequest).toHaveBeenCalledWith(
        "GET",
        "/email/domain/amcoeur.org/mailingList/amcoeur/subscriber",
        undefined,
        expect.any(Function),
      );
      expect(result.subscribers).toEqual(["fresh@example.com"]);
      expect(result.fromCache).toBe(false);
      expect(Date.parse(result.fetchedAt)).not.toBeNaN();
      expect(redisService.setCache).toHaveBeenCalledWith(
        cacheKey,
        {
          subscribers: ["fresh@example.com"],
          fetchedAt: result.fetchedAt,
        },
        3600,
      );
    });

    it("re-throws OvhApiError instead of returning an empty array on OVH failure", async () => {
      vi.mocked(redisService.getCache).mockResolvedValue(null);
      mockOvhRequest.mockImplementation(
        (_method, _path, _params, cb: (err: unknown, data: unknown) => void) => {
          cb(503, "Service Unavailable");
        },
      );

      await expect(getMailingListSubscribers(domain, list)).rejects.toThrow(
        OvhApiError,
      );
      await expect(getMailingListSubscribers(domain, list)).rejects.toMatchObject({
        statusCode: 503,
        message: "Service Unavailable",
      });
      expect(redisService.setCache).not.toHaveBeenCalled();
    });
  });

  describe("addSubscriberToMailingList", () => {
    it("adds normalized email and invalidates cache by default", async () => {
      mockOvhRequest.mockImplementation(
        (_method, _path, _params, cb: (err: unknown, data: unknown) => void) => {
          cb(null, null);
        },
      );

      const result = await addSubscriberToMailingList(
        domain,
        list,
        "  User+Tag@Example.COM ",
      );

      expect(result).toEqual({ alreadyPresent: false });
      expect(mockOvhRequest).toHaveBeenCalledWith(
        "POST",
        "/email/domain/amcoeur.org/mailingList/amcoeur/subscriber",
        { email: "user+tag@example.com" },
        expect.any(Function),
      );
      expect(redisService.invalidateCache).toHaveBeenCalledWith(cacheKey);
    });

    it("skips cache invalidation when invalidateCache is false", async () => {
      mockOvhRequest.mockImplementation(
        (_method, _path, _params, cb: (err: unknown, data: unknown) => void) => {
          cb(null, null);
        },
      );

      await addSubscriberToMailingList(domain, list, "batch@example.com", {
        invalidateCache: false,
      });

      expect(redisService.invalidateCache).not.toHaveBeenCalled();
    });

    it("treats HTTP 409 from OVH callback as idempotent without throwing", async () => {
      mockOvhRequest.mockImplementation(
        (_method, _path, _params, cb: (err: unknown, data: unknown) => void) => {
          cb(409, "Subscriber already exists");
        },
      );

      const result = await addSubscriberToMailingList(
        domain,
        list,
        "existing@example.com",
      );

      expect(result).toEqual({ alreadyPresent: true });
    });

    it("re-throws OvhApiError on non-409 failures", async () => {
      mockOvhRequest.mockImplementation(
        (_method, _path, _params, cb: (err: unknown, data: unknown) => void) => {
          cb(500, "Internal OVH error");
        },
      );

      await expect(
        addSubscriberToMailingList(domain, list, "fail@example.com"),
      ).rejects.toMatchObject({
        name: "OvhApiError",
        statusCode: 500,
        message: "Internal OVH error",
      });
    });
  });

  describe("removeFromMailingList", () => {
    it("URL-encodes special characters in email and invalidates cache by default", async () => {
      mockOvhRequest.mockImplementation(
        (_method, _path, _params, cb: (err: unknown, data: unknown) => void) => {
          cb(null, null);
        },
      );

      const result = await removeFromMailingList(
        domain,
        list,
        "User+News@Example.com",
      );

      expect(result).toEqual({ notFound: false });
      expect(mockOvhRequest).toHaveBeenCalledWith(
        "DELETE",
        "/email/domain/amcoeur.org/mailingList/amcoeur/subscriber/user%2Bnews%40example.com",
        undefined,
        expect.any(Function),
      );
      expect(redisService.invalidateCache).toHaveBeenCalledWith(cacheKey);
    });

    it("skips cache invalidation when invalidateCache is false", async () => {
      mockOvhRequest.mockImplementation(
        (_method, _path, _params, cb: (err: unknown, data: unknown) => void) => {
          cb(null, null);
        },
      );

      await removeFromMailingList(domain, list, "batch@example.com", {
        invalidateCache: false,
      });

      expect(redisService.invalidateCache).not.toHaveBeenCalled();
    });

    it("treats HTTP 404 from OVH callback as idempotent without throwing", async () => {
      mockOvhRequest.mockImplementation(
        (_method, _path, _params, cb: (err: unknown, data: unknown) => void) => {
          cb(404, "Subscriber not found");
        },
      );

      const result = await removeFromMailingList(
        domain,
        list,
        "missing@example.com",
      );

      expect(result).toEqual({ notFound: true });
    });

    it("re-throws OvhApiError on non-404 failures", async () => {
      mockOvhRequest.mockImplementation(
        (_method, _path, _params, cb: (err: unknown, data: unknown) => void) => {
          cb(502, "Bad Gateway");
        },
      );

      await expect(
        removeFromMailingList(domain, list, "fail@example.com"),
      ).rejects.toMatchObject({
        name: "OvhApiError",
        statusCode: 502,
        message: "Bad Gateway",
      });
    });
  });

  describe("invalidateMailingListCache", () => {
    it("deletes the expected Redis key", async () => {
      await invalidateMailingListCache(domain, list);
      expect(redisService.invalidateCache).toHaveBeenCalledWith(cacheKey);
    });
  });
});
