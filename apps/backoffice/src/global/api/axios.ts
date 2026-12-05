import axios, { AxiosError } from "axios";

import router from "../../routes";
import { queryClient } from "./queryClient";

axios.defaults.withCredentials = true;

const isAuthRoute = (pathname: string) =>
  pathname === "/login" || pathname.startsWith("/login/");

export const logout = async () => {
  try {
    await axios.post("/api/auth/logout");
  } catch {
    // Always clear client state even if session is already expired
  } finally {
    queryClient.removeQueries({ queryKey: ["currentUser"] });
    router.navigate("/login", { replace: true });
  }
};

axios.interceptors.response.use(
  (response) => response,
  (error: AxiosError) => {
    if (
      error.response?.status === 401 &&
      !isAuthRoute(window.location.pathname)
    ) {
      queryClient.removeQueries({ queryKey: ["currentUser"] });
      router.navigate("/login", { replace: true });
    }
    return Promise.reject(error);
  },
);
