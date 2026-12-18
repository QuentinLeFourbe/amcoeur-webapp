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
    // Always clear client state even if the session is already expired
  } finally {
    queryClient.setQueryData(["currentUser"], { data: null });
    void router.navigate("/login", { replace: true });
  }
};

/**
 * Global 401 response interceptor:
 * - Ignores the `/api/users/current` auth probe (handled directly by React Router loaders)
 * - Never interrupts an in-flight navigation to `/login`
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
