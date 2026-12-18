import axios, { AxiosError } from "axios";

import router from "../../routes";
import { queryClient } from "./queryClient";
import { CURRENT_USER_ENDPOINT } from "./users";

axios.defaults.withCredentials = true;

const isAuthRoute = (pathname: string) =>
  pathname === "/login" || pathname.startsWith("/login/");

const isCurrentUserProbe = (url: string | undefined): boolean => {
  if (!url) return false;
  return url === CURRENT_USER_ENDPOINT || url.endsWith(CURRENT_USER_ENDPOINT);
};

export const logout = async () => {
  try {
    await axios.post("/api/auth/logout");
  } catch {
    // Nettoie toujours l'état client même si la session est déjà expirée
  } finally {
    queryClient.setQueryData(["currentUser"], { data: null });
    void router.navigate("/login", { replace: true });
  }
};

/**
 * Intercepteur global 401 :
 * - Ignore la sonde `/api/users/current` (gérée directement par les loaders React Router)
 * - N'interrompt jamais une navigation déjà en cours vers `/login`
 */
export const handleUnauthorizedResponse = (
  error: AxiosError,
): Promise<never> => {
  if (error.response?.status === 401) {
    if (isCurrentUserProbe(error.config?.url)) {
      return Promise.reject(error);
    }

    const currentPathname = router.state.location.pathname;
    const targetPathname = router.state.navigation.location?.pathname;
    const alreadyOnOrHeadingToAuth =
      isAuthRoute(window.location.pathname) ||
      isAuthRoute(currentPathname) ||
      (targetPathname !== undefined && isAuthRoute(targetPathname));

    queryClient.setQueryData(["currentUser"], { data: null });

    if (!alreadyOnOrHeadingToAuth) {
      void router.navigate("/login", { replace: true });
    }
  }
  return Promise.reject(error);
};

axios.interceptors.response.use(
  (response) => response,
  handleUnauthorizedResponse,
);
