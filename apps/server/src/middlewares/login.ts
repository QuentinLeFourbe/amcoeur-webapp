import type { UserPermission, UserServerData } from "@amcoeur/types";
import { UserRole } from "@amcoeur/types";
import type { NextFunction, Request, Response } from "express";

import {
  getSessionCookieOptions,
  SESSION_COOKIE_NAME,
} from "../controllers/auth.js";
import User from "../models/user.js";
import {
  cacheUser,
  deleteSession,
  getCachedUser,
  getSession,
  SESSION_REFRESH_INTERVAL_MS,
  touchSession,
} from "../services/redisService.js";
import { checkUserPermissions } from "../utils/user.js";

const extractUser = async (req: Request, res: Response) => {
  const sessionId = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  if (!sessionId) {
    throw new Error("Missing session cookie");
  }

  const session = await getSession(sessionId);
  if (!session) {
    throw new Error("Invalid or expired session");
  }

  let user: UserServerData | null = await getCachedUser(session.userId);
  if (!user) {
    const dbUser = await User.findById(session.userId);
    if (!dbUser) {
      await deleteSession(sessionId);
      throw new Error("User no longer exists");
    }
    user = dbUser as UserServerData;
    await cacheUser(user);
  }

  if (
    process.env.ADMIN_MS_ID &&
    user.microsoftId === process.env.ADMIN_MS_ID &&
    (!checkUserPermissions(user, [UserRole.ADMIN]) ||
      checkUserPermissions(user, [UserRole.INACTIVE]))
  ) {
    const promoted = await User.findByIdAndUpdate(
      user._id,
      { permissions: [UserRole.ADMIN] },
      { new: true },
    );
    if (promoted) {
      user = promoted as UserServerData;
      await cacheUser(user);
    }
  }

  if (Date.now() - session.lastAccessedAt > SESSION_REFRESH_INTERVAL_MS) {
    await touchSession(sessionId, session);
    res.cookie(SESSION_COOKIE_NAME, sessionId, getSessionCookieOptions());
  }

  res.locals.user = user;
};

/**
 * Generic middleware to check if user has required permissions
 */
export const requiresPermission = (...permissions: UserPermission[]) => {
  return async (req: Request, res: Response, next: NextFunction) => {
    try {
      await extractUser(req, res);
      const user = res.locals.user as UserServerData;

      if (!user) {
        return res.status(401).json({ message: "Unauthorized" });
      }

      if (checkUserPermissions(user, [UserRole.INACTIVE])) {
        return res.status(401).json({ message: "Account inactive" });
      }

      // Admin has all rights
      if (checkUserPermissions(user, [UserRole.ADMIN])) {
        return next();
      }

      // If no specific permissions required, just being active is enough
      if (permissions.length === 0) {
        return next();
      }

      // Check if user has any of the required permissions
      if (checkUserPermissions(user, permissions)) {
        return next();
      }

      res.locals.logger?.warn(
        `User ${user.email} attempted unauthorized access to ${req.originalUrl}`,
      );
      return res
        .status(403)
        .json({ message: "Forbidden: Insufficient permissions" });
    } catch (_error) {
      res.locals.logger?.error(_error);
      return res.status(401).json({ message: "Unauthorized" });
    }
  };
};

export const requiresLogin = async (
  req: Request,
  res: Response,
  next: NextFunction,
) => {
  try {
    await extractUser(req, res);
    return next();
  } catch {
    return res.status(401).json({ message: "Unauthorized" });
  }
};

// Convenience aliases for common checks
export const requiresActive = requiresPermission();
export const requiresAdmin = requiresPermission(UserRole.ADMIN);
