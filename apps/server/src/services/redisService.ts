import type { UserServerData } from "@amcoeur/types";
import crypto from "crypto";
import { createClient } from "redis";

import { logger } from "../utils/logger.js";
import { cacheOperationsTotal } from "./metricsService.js";

export type OAuthProvider = "google" | "microsoft";

export type OAuthStatePayload = {
  provider: OAuthProvider;
  codeVerifier: string;
  nonce: string;
  redirectUri: string;
};

export type SessionData = {
  userId: string;
  provider: OAuthProvider;
  createdAt: number;
  lastAccessedAt: number;
};

export const OAUTH_STATE_TTL_SECONDS = 10 * 60; // 10 minutes
export const SESSION_TTL_SECONDS = 7 * 24 * 60 * 60; // 7 days
export const SESSION_REFRESH_INTERVAL_MS = 60 * 60 * 1000; // 1 hour
export const USER_CACHE_TTL_SECONDS = 5 * 60; // 5 minutes

export const redisClient = createClient({ url: process.env.REDIS_URL || "" });

redisClient.on("connect", () => logger.info("Connected to Redis"));

redisClient.on("error", (err) => logger.error("Redis client error", err));

/**
 * Fonctions de mise en cache génériques instrumentées
 */
export const setCache = async (key: string, value: unknown, ttlInSeconds = 3600) => {
  try {
    await redisClient.set(key, JSON.stringify(value), {
      EX: ttlInSeconds,
    });
    cacheOperationsTotal.inc({ operation: "set", result: "success" });
  } catch (error) {
    logger.error(`Erreur lors de l'écriture dans le cache Redis (clé: ${key})`, error);
    cacheOperationsTotal.inc({ operation: "set", result: "error" });
  }
};

export const getCache = async <T>(key: string): Promise<T | null> => {
  try {
    const data = await redisClient.get(key);
    if (!data) {
      cacheOperationsTotal.inc({ operation: "get", result: "miss" });
      return null;
    }
    cacheOperationsTotal.inc({ operation: "get", result: "hit" });
    return JSON.parse(data) as T;
  } catch (error) {
    logger.error(`Erreur lors de la lecture du cache Redis (clé: ${key})`, error);
    cacheOperationsTotal.inc({ operation: "get", result: "error" });
    return null;
  }
};

export const invalidateCache = async (key: string) => {
  try {
    await redisClient.del(key);
    cacheOperationsTotal.inc({ operation: "del", result: "success" });
  } catch (error) {
    logger.error(`Erreur lors de l'invalidation du cache Redis (clé: ${key})`, error);
    cacheOperationsTotal.inc({ operation: "del", result: "error" });
  }
};

// Script Lua pour libérer un verrou uniquement si le propriétaire correspond
const RELEASE_LOCK_SCRIPT = `
  if redis.call("get", KEYS[1]) == ARGV[1] then
    return redis.call("del", KEYS[1])
  else
    return 0
  end
`;

/**
 * Acquiert un verrou distribué atomique dans Redis (SET NX EX).
 * Retourne true si le verrou est acquis, false s'il est déjà détenu.
 */
export const acquireLock = async (
  key: string,
  ownerId: string,
  ttlInSeconds: number,
): Promise<boolean> => {
  const result = await redisClient.set(key, ownerId, {
    NX: true,
    EX: ttlInSeconds,
  });
  return result === "OK";
};

/**
 * Retourne l'identifiant du propriétaire actuel d'un verrou Redis, ou null s'il est libre.
 */
export const getLockOwner = async (key: string): Promise<string | null> => {
  return await redisClient.get(key);
};

/**
 * Libère un verrou distribué uniquement s'il appartient bien à ownerId.
 */
export const releaseLock = async (
  key: string,
  ownerId: string,
): Promise<void> => {
  try {
    await redisClient.eval(RELEASE_LOCK_SCRIPT, {
      keys: [key],
      arguments: [ownerId],
    });
  } catch (error) {
    logger.error(`Erreur lors de la libération du verrou Redis (clé: ${key})`, error);
  }
};

// --- OAuth transient state (PKCE + nonce + CSRF state) ---

const oauthStateKey = (state: string) => `oauth_state:${state}`;

export const saveOAuthState = async (
  state: string,
  payload: OAuthStatePayload,
  ttlSeconds = OAUTH_STATE_TTL_SECONDS,
) => {
  await redisClient.set(oauthStateKey(state), JSON.stringify(payload), {
    EX: ttlSeconds,
  });
};

export const consumeOAuthState = async (
  state: string,
): Promise<OAuthStatePayload | null> => {
  const raw = await redisClient.getDel(oauthStateKey(state));
  if (!raw) {
    return null;
  }
  return JSON.parse(raw) as OAuthStatePayload;
};

// --- Server-side sessions ---

const sessionKey = (sessionId: string) => `session:${sessionId}`;
const userSessionsKey = (userId: string) => `user_sessions:${userId}`;

export const createSession = async (
  userId: string,
  provider: OAuthProvider,
): Promise<string> => {
  const sessionId = crypto.randomBytes(32).toString("base64url");
  const now = Date.now();
  const payload: SessionData = {
    userId,
    provider,
    createdAt: now,
    lastAccessedAt: now,
  };

  await redisClient.set(sessionKey(sessionId), JSON.stringify(payload), {
    EX: SESSION_TTL_SECONDS,
  });
  await redisClient.sAdd(userSessionsKey(userId), sessionId);
  await redisClient.expire(userSessionsKey(userId), SESSION_TTL_SECONDS);

  return sessionId;
};

export const getSession = async (
  sessionId: string,
): Promise<SessionData | null> => {
  const raw = await redisClient.get(sessionKey(sessionId));
  if (!raw) {
    return null;
  }
  return JSON.parse(raw) as SessionData;
};

export const touchSession = async (
  sessionId: string,
  session: SessionData,
): Promise<void> => {
  const updated: SessionData = {
    ...session,
    lastAccessedAt: Date.now(),
  };
  await redisClient.set(sessionKey(sessionId), JSON.stringify(updated), {
    EX: SESSION_TTL_SECONDS,
  });
  await redisClient.expire(userSessionsKey(session.userId), SESSION_TTL_SECONDS);
};

export const deleteSession = async (sessionId: string): Promise<void> => {
  const session = await getSession(sessionId);
  await redisClient.del(sessionKey(sessionId));
  if (session?.userId) {
    await redisClient.sRem(userSessionsKey(session.userId), sessionId);
  }
};

export const deleteAllUserSessions = async (userId: string): Promise<void> => {
  const sessionIds = await redisClient.sMembers(userSessionsKey(userId));
  if (sessionIds.length > 0) {
    await redisClient.del(sessionIds.map(sessionKey));
  }
  await redisClient.del(userSessionsKey(userId));
};

// --- User lookup cache ---

const userCacheKey = (userId: string) => `user:${userId}`;

export const cacheUser = async (
  user: UserServerData,
  ttlSeconds = USER_CACHE_TTL_SECONDS,
): Promise<void> => {
  await redisClient.set(userCacheKey(user._id.toString()), JSON.stringify(user), {
    EX: ttlSeconds,
  });
};

export const getCachedUser = async (
  userId: string,
): Promise<UserServerData | null> => {
  const raw = await redisClient.get(userCacheKey(userId));
  if (!raw) {
    return null;
  }
  return JSON.parse(raw) as UserServerData;
};

export const invalidateCachedUser = async (userId: string): Promise<void> => {
  await redisClient.del(userCacheKey(userId));
};
