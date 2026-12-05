import { UserRole, type UserServerData } from "@amcoeur/types";
import type { NextFunction, Request, Response } from "express";
import type mongoose from "mongoose";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { SESSION_COOKIE_NAME } from "../../controllers/auth.js";
import User from "../../models/user.js";
import * as redisService from "../../services/redisService.js";
import { requiresLogin, requiresPermission } from "../login.js";

vi.mock("../../models/user.js", () => ({
  default: {
    findById: vi.fn(),
    findByIdAndUpdate: vi.fn(),
  },
}));

vi.mock("../../services/redisService.js", async () => {
  const actual = await vi.importActual<typeof redisService>(
    "../../services/redisService.js",
  );
  return {
    ...actual,
    getSession: vi.fn(),
    getCachedUser: vi.fn(),
    cacheUser: vi.fn(),
    touchSession: vi.fn(),
    deleteSession: vi.fn(),
  };
});

describe("login middleware (BFF sessions)", () => {
  let req: Partial<Request>;
  let res: Partial<Response>;
  let next: NextFunction;

  const activeUser = {
    _id: "user-123" as unknown as mongoose.Types.ObjectId,
    fullname: "Jane Doe",
    email: "jane@amcoeur.org",
    permissions: [UserRole.ADOPTION_MANAGER],
  } as UserServerData;

  beforeEach(() => {
    vi.clearAllMocks();
    req = {
      cookies: {},
      originalUrl: "/adoptions",
    };
    res = {
      locals: {
        logger: {
          warn: vi.fn(),
          error: vi.fn(),
        },
      },
      status: vi.fn().mockReturnThis(),
      json: vi.fn(),
      cookie: vi.fn(),
    };
    next = vi.fn();
  });

  it("returns 401 when session cookie is missing", async () => {
    await requiresLogin(req as Request, res as Response, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("returns 401 when Redis session does not exist", async () => {
    req.cookies = { [SESSION_COOKIE_NAME]: "unknown-session" };
    vi.mocked(redisService.getSession).mockResolvedValue(null);

    await requiresLogin(req as Request, res as Response, next);
    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("populates res.locals.user and calls next for valid session", async () => {
    req.cookies = { [SESSION_COOKIE_NAME]: "valid-session" };
    vi.mocked(redisService.getSession).mockResolvedValue({
      userId: "user-123",
      provider: "google",
      createdAt: Date.now(),
      lastAccessedAt: Date.now(),
    });
    vi.mocked(redisService.getCachedUser).mockResolvedValue(null);
    vi.mocked(User.findById).mockResolvedValue(activeUser as never);

    await requiresLogin(req as Request, res as Response, next);

    expect(redisService.cacheUser).toHaveBeenCalledWith(activeUser);
    expect(res.locals?.user).toEqual(activeUser);
    expect(next).toHaveBeenCalled();
  });

  it("refreshes sliding session TTL and cookie when older than refresh interval", async () => {
    req.cookies = { [SESSION_COOKIE_NAME]: "stale-session" };
    const staleSession = {
      userId: "user-123",
      provider: "google" as const,
      createdAt: Date.now() - 3 * 60 * 60 * 1000,
      lastAccessedAt: Date.now() - 2 * 60 * 60 * 1000,
    };
    vi.mocked(redisService.getSession).mockResolvedValue(staleSession);
    vi.mocked(redisService.getCachedUser).mockResolvedValue(activeUser);

    await requiresLogin(req as Request, res as Response, next);

    expect(redisService.touchSession).toHaveBeenCalledWith(
      "stale-session",
      staleSession,
    );
    expect(res.cookie).toHaveBeenCalledWith(
      SESSION_COOKIE_NAME,
      "stale-session",
      expect.objectContaining({ httpOnly: true, sameSite: "lax" }),
    );
    expect(next).toHaveBeenCalled();
  });

  it("blocks inactive users with 401 on requiresPermission", async () => {
    req.cookies = { [SESSION_COOKIE_NAME]: "inactive-session" };
    vi.mocked(redisService.getSession).mockResolvedValue({
      userId: "user-inactive",
      provider: "google",
      createdAt: Date.now(),
      lastAccessedAt: Date.now(),
    });
    vi.mocked(redisService.getCachedUser).mockResolvedValue({
      ...activeUser,
      permissions: [UserRole.INACTIVE],
    });

    const middleware = requiresPermission(UserRole.ADOPTION_MANAGER);
    await middleware(req as Request, res as Response, next);

    expect(res.status).toHaveBeenCalledWith(401);
    expect(next).not.toHaveBeenCalled();
  });

  it("returns 403 when active user lacks required permission", async () => {
    req.cookies = { [SESSION_COOKIE_NAME]: "valid-session" };
    vi.mocked(redisService.getSession).mockResolvedValue({
      userId: "user-123",
      provider: "google",
      createdAt: Date.now(),
      lastAccessedAt: Date.now(),
    });
    vi.mocked(redisService.getCachedUser).mockResolvedValue(activeUser);

    const middleware = requiresPermission(UserRole.EMAILING_MANAGER);
    await middleware(req as Request, res as Response, next);

    expect(res.status).toHaveBeenCalledWith(403);
    expect(next).not.toHaveBeenCalled();
  });

  it("allows admin user on any permission check", async () => {
    req.cookies = { [SESSION_COOKIE_NAME]: "admin-session" };
    vi.mocked(redisService.getSession).mockResolvedValue({
      userId: "admin-1",
      provider: "microsoft",
      createdAt: Date.now(),
      lastAccessedAt: Date.now(),
    });
    vi.mocked(redisService.getCachedUser).mockResolvedValue({
      ...activeUser,
      permissions: [UserRole.ADMIN],
    });

    const middleware = requiresPermission(UserRole.EMAILING_MANAGER);
    await middleware(req as Request, res as Response, next);

    expect(next).toHaveBeenCalled();
  });
});
