import { UserClientData } from "@amcoeur/types";
import axios from "axios";

export const CURRENT_USER_ENDPOINT = "/api/users/current";

export interface CurrentUserResult {
  data: UserClientData | null;
}

export const logoutRequest = () => axios.post("/api/auth/logout");

/**
 * Récupère l'utilisateur courant.
 * Une réponse 401 est traduite en `{ data: null }` afin de mettre en cache l'état non authentifié
 * sans déclencher de retries ni de double requête lors de la redirection vers `/login`.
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
