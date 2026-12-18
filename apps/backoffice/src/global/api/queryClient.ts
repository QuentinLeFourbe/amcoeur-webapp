import { QueryClient } from "@tanstack/react-query";
import axios from "axios";

const NON_RETRYABLE_HTTP_STATUSES = new Set([401, 403]);

/**
 * Empêche TanStack Query de réessayer automatiquement sur les erreurs d'authentification (401/403).
 */
export const shouldRetryQuery = (
  failureCount: number,
  error: unknown,
): boolean => {
  if (
    axios.isAxiosError(error) &&
    error.response?.status !== undefined &&
    NON_RETRYABLE_HTTP_STATUSES.has(error.response.status)
  ) {
    return false;
  }
  return failureCount < 3;
};

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: shouldRetryQuery,
    },
  },
});
