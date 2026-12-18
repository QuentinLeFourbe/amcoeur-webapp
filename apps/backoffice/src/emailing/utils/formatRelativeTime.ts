import type { TFunction } from "i18next";

/**
 * Formate un horodatage ISO en libellé de fraîcheur lisible via i18next.
 */
export const formatOvhFreshness = (
  fetchedAt: string | undefined,
  t: TFunction,
  nowMs: number = Date.now(),
): string => {
  if (!fetchedAt) {
    return t("emailing.header.freshness.unknown");
  }

  const parsedMs = Date.parse(fetchedAt);
  if (Number.isNaN(parsedMs) || parsedMs <= 0) {
    return t("emailing.header.freshness.unknown");
  }

  const diffSeconds = Math.max(0, Math.floor((nowMs - parsedMs) / 1000));
  if (diffSeconds < 60) {
    return t("emailing.header.freshness.justNow");
  }

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return t("emailing.header.freshness.minutesAgo", { count: diffMinutes });
  }

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return t("emailing.header.freshness.hoursAgo", { count: diffHours });
  }

  const diffDays = Math.floor(diffHours / 24);
  return t("emailing.header.freshness.daysAgo", { count: diffDays });
};
