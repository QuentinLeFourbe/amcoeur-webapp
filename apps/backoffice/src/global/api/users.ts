import { UserClientData } from "@amcoeur/types";
import axios from "axios";

export const CURRENT_USER_ENDPOINT = "/api/users/current";

export interface CurrentUserResult {
  data: UserClientData | null;
}

export const logoutRequest = () => axios.post("/api/auth/logout");

/**
 * Fetches the currently authenticated user.
 * Translates a 401 response into `{ data: null }` so the unauthenticated state can be cached
 * without triggering retries or a second request during `/login` redirection.
 */
export const getCurrentUser = async (): Promise<CurrentUserResult> => {
  try {
    const response = await axios.get<UserClientData>(CURRENT_USER_ENDPOINT);
    return { data: response.data };
  } catch (error) {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      return { data: null };
    }
    throw error;
  }
};
