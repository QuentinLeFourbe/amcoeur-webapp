import Ovh from "@ovhcloud/node-ovh";

import { logger } from "../utils/logger.js";
import { getCache, invalidateCache, setCache } from "./redisService.js";

type HttpMethod = "GET" | "POST" | "PUT" | "DELETE" | "PATCH";

export interface MailingListSubscribersCache {
  subscribers: string[];
  fetchedAt: string;
}

export interface MailingListSubscribersResult {
  subscribers: string[];
  fetchedAt: string;
  fromCache: boolean;
}

export interface GetSubscribersOptions {
  forceRefresh?: boolean;
}

export interface SubscriberMutationOptions {
  invalidateCache?: boolean;
}

/**
 * Erreur typée représentant un échec d'appel à l'API OVH.
 */
export class OvhApiError extends Error {
  public readonly statusCode?: number;

  constructor(message: string, statusCode?: number, cause?: unknown) {
    super(message, cause !== undefined ? { cause } : undefined);
    this.name = "OvhApiError";
    this.statusCode = statusCode;
  }
}

const MAILING_LIST_CACHE_TTL_SECONDS = 3600;

let ovhClientInstance: ReturnType<typeof Ovh> | null = null;

/**
 * Initialise le client OVH à la demande pour éviter les erreurs au chargement du module sans clés.
 */
const getOvhClient = (): ReturnType<typeof Ovh> => {
  if (!ovhClientInstance) {
    ovhClientInstance = Ovh({
      endpoint: "ovh-eu",
      appKey: process.env.OVH_APP_KEY ?? "",
      appSecret: process.env.OVH_APP_SECRET ?? "",
      consumerKey: process.env.OVH_CONSUMER_KEY ?? "",
    });
  }
  return ovhClientInstance;
};

/**
 * Réinitialise l'instance mise en cache du client OVH (utile pour les tests unitaires).
 */
export const resetOvhClient = (): void => {
  ovhClientInstance = null;
};

const extractNumericStatus = (value: Record<string, unknown>): number | undefined => {
  for (const key of ["statusCode", "code", "error"] as const) {
    const candidate = value[key];
    if (typeof candidate === "number" && Number.isFinite(candidate)) {
      return candidate;
    }
  }
  return undefined;
};

/**
 * Normalise les différents formats d'erreurs renvoyés par @ovhcloud/node-ovh :
 * - Erreur HTTP : callback(res.statusCode, response.message)
 * - Erreur réseau / chaîne : callback(errno | Error | string)
 */
const normalizeOvhError = (err: unknown, data?: unknown): OvhApiError => {
  if (err instanceof OvhApiError) {
    return err;
  }

  if (typeof err === "number") {
    const detail =
      typeof data === "string" && data.trim().length > 0
        ? data.trim()
        : `OVH API error (HTTP ${err})`;
    return new OvhApiError(detail, err);
  }

  if (err instanceof Error) {
    const statusCode = extractNumericStatus(err as unknown as Record<string, unknown>);
    return new OvhApiError(err.message, statusCode, err);
  }

  if (typeof err === "object" && err !== null) {
    const record = err as Record<string, unknown>;
    const statusCode = extractNumericStatus(record);
    const message =
      typeof record.message === "string" && record.message.trim().length > 0
        ? record.message.trim()
        : statusCode !== undefined
          ? `OVH API error (HTTP ${statusCode})`
          : "Unknown OVH API error";
    return new OvhApiError(message, statusCode, err);
  }

  if (typeof err === "string" && err.trim().length > 0) {
    return new OvhApiError(err.trim());
  }

  return new OvhApiError("Unknown OVH API error", undefined, err);
};

/**
 * Helper pour transformer les requêtes OVH en Promesses avec erreurs normalisées.
 */
const ovhRequest = <T>(
  method: HttpMethod,
  path: string,
  params?: object,
): Promise<T> => {
  return new Promise((resolve, reject) => {
    getOvhClient().request(method, path, params, (err: unknown, data: unknown) => {
      if (err) {
        return reject(normalizeOvhError(err, data));
      }
      resolve(data as T);
    });
  });
};

export const getMailingListCacheKey = (domain: string, mailingList: string): string =>
  `ml_subscribers_${domain}_${mailingList}`;

/**
 * Invalide explicitement le cache Redis d'une mailing list OVH.
 */
export const invalidateMailingListCache = async (
  domain: string,
  mailingList: string,
): Promise<void> => {
  await invalidateCache(getMailingListCacheKey(domain, mailingList));
};

const parseCachedSubscribers = (
  cached: unknown,
): MailingListSubscribersCache | null => {
  if (!cached) {
    return null;
  }

  // Compatibilité avec l'ancien format string[] potentiellement encore présent dans Redis
  if (Array.isArray(cached) && cached.every((item) => typeof item === "string")) {
    return {
      subscribers: cached,
      fetchedAt: new Date(0).toISOString(),
    };
  }

  if (typeof cached === "object" && cached !== null) {
    const record = cached as Record<string, unknown>;
    if (
      Array.isArray(record.subscribers) &&
      record.subscribers.every((item) => typeof item === "string") &&
      typeof record.fetchedAt === "string"
    ) {
      return {
        subscribers: record.subscribers,
        fetchedAt: record.fetchedAt,
      };
    }
  }

  return null;
};

/**
 * Récupère les abonnés d'une mailing list OVH avec horodatage du cache Redis.
 * Relance toujours les erreurs OVH (ne retourne jamais un tableau vide silencieux).
 */
export async function getMailingListSubscribersWithMeta(
  domain: string,
  mailingList: string,
  options: GetSubscribersOptions = {},
): Promise<MailingListSubscribersResult> {
  const cacheKey = getMailingListCacheKey(domain, mailingList);
  const { forceRefresh = false } = options;

  if (!forceRefresh) {
    const rawCached = await getCache<unknown>(cacheKey);
    const cached = parseCachedSubscribers(rawCached);
    if (cached) {
      logger.info(`Récupération des abonnés ${mailingList} depuis le cache Redis`);
      return {
        subscribers: cached.subscribers,
        fetchedAt: cached.fetchedAt,
        fromCache: true,
      };
    }
  }

  try {
    logger.info(
      `Appel API OVH pour récupérer les abonnés ${mailingList}${forceRefresh ? " (forceRefresh)" : ""}`,
    );
    const path = `/email/domain/${encodeURIComponent(domain)}/mailingList/${encodeURIComponent(mailingList)}/subscriber`;
    const subscribers = await ovhRequest<string[]>("GET", path);
    const fetchedAt = new Date().toISOString();

    const cachePayload: MailingListSubscribersCache = {
      subscribers,
      fetchedAt,
    };
    await setCache(cacheKey, cachePayload, MAILING_LIST_CACHE_TTL_SECONDS);

    return {
      subscribers,
      fetchedAt,
      fromCache: false,
    };
  } catch (error) {
    const ovhError = normalizeOvhError(error);
    logger.error(`Erreur récupération abonnés OVH (${mailingList})`, {
      error: ovhError.message,
      statusCode: ovhError.statusCode,
    });
    throw ovhError;
  }
}

/**
 * Récupère uniquement la liste des emails abonnés à une mailing list OVH.
 */
export async function getMailingListSubscribers(
  domain: string,
  mailingList: string,
  options: GetSubscribersOptions = {},
): Promise<string[]> {
  const result = await getMailingListSubscribersWithMeta(domain, mailingList, options);
  return result.subscribers;
}

/**
 * Supprime un abonné d'une mailing list OVH.
 * Un code 404 est traité de manière idempotente ; toute autre erreur est relancée.
 */
export async function removeFromMailingList(
  domain: string,
  mailingList: string,
  email: string,
  options: SubscriberMutationOptions = {},
): Promise<{ notFound: boolean }> {
  const normalizedEmail = email.toLowerCase().trim();
  const shouldInvalidateCache = options.invalidateCache !== false;

  try {
    const path = `/email/domain/${encodeURIComponent(domain)}/mailingList/${encodeURIComponent(mailingList)}/subscriber/${encodeURIComponent(normalizedEmail)}`;
    await ovhRequest<void>("DELETE", path);
    logger.info(`Email ${normalizedEmail} removed successfully from ${mailingList}`);

    if (shouldInvalidateCache) {
      await invalidateMailingListCache(domain, mailingList);
    }

    return { notFound: false };
  } catch (error) {
    const ovhError = normalizeOvhError(error);
    if (ovhError.statusCode === 404) {
      logger.info(
        `Email ${normalizedEmail} déjà absent de la mailing list OVH (${mailingList})`,
      );
      return { notFound: true };
    }

    logger.error(`Erreur suppression email OVH (${normalizedEmail})`, {
      error: ovhError.message,
      statusCode: ovhError.statusCode,
    });
    throw ovhError;
  }
}

/**
 * Ajoute un abonné à une mailing list OVH.
 * Un code 409 (déjà présent) est traité de manière idempotente ; toute autre erreur est relancée.
 */
export async function addSubscriberToMailingList(
  domain: string,
  mailingList: string,
  email: string,
  options: SubscriberMutationOptions = {},
): Promise<{ alreadyPresent: boolean }> {
  const normalizedEmail = email.toLowerCase().trim();
  const shouldInvalidateCache = options.invalidateCache !== false;

  try {
    const path = `/email/domain/${encodeURIComponent(domain)}/mailingList/${encodeURIComponent(mailingList)}/subscriber`;
    await ovhRequest<void>("POST", path, { email: normalizedEmail });
    logger.info(`Email ${normalizedEmail} added successfully to ${mailingList}`);

    if (shouldInvalidateCache) {
      await invalidateMailingListCache(domain, mailingList);
    }

    return { alreadyPresent: false };
  } catch (error) {
    const ovhError = normalizeOvhError(error);
    if (ovhError.statusCode === 409) {
      logger.info(
        `Email ${normalizedEmail} déjà présent dans la mailing list OVH (${mailingList})`,
      );
      return { alreadyPresent: true };
    }

    logger.error(`Erreur ajout email OVH (${normalizedEmail})`, {
      error: ovhError.message,
      statusCode: ovhError.statusCode,
    });
    throw ovhError;
  }
}
