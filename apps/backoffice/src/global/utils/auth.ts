import { UserClientData } from "@amcoeur/types";
import axios from "axios";
import { redirect } from "react-router";

import { queryClient } from "../api/queryClient";
import { getCurrentUser } from "../api/users";

export type OAuthProvider = "google" | "microsoft";

/**
 * Demande au backend BFF de générer l'URL d'autorisation OIDC (PKCE + state + nonce)
 * et de poser le cookie HttpOnly de corrélation state.
 */
export const getOAuthLoginUrl = async (
  provider: OAuthProvider,
  redirectUri = `${window.location.origin}/login/redirect`,
): Promise<string> => {
  const { data } = await axios.get<{ url: string }>(
    `/api/auth/${provider}/url`,
    {
      params: { redirectUri },
    },
  );
  return data.url;
};

/**
 * Transmet l'URL de callback OAuth au backend BFF pour échanger le code,
 * valider le jeton d'identité et créer la session HttpOnly.
 */
export const completeOAuthCallback = async (
  callbackUrl: string,
): Promise<UserClientData> => {
  const { data } = await axios.post<{ user: UserClientData }>(
    "/api/auth/callback",
    { callbackUrl },
  );
  return data.user;
};

export const userMustBeAuthedLoader = async () => {
  try {
    await queryClient.ensureQueryData({
      queryKey: ["currentUser"],
      queryFn: getCurrentUser,
    });
    return null;
  } catch {
    return redirect("/login");
  }
};

export const userMustNotBeAuthedLoader = async () => {
  try {
    await queryClient.ensureQueryData({
      queryKey: ["currentUser"],
      queryFn: getCurrentUser,
    });
    return redirect("/");
  } catch {
    return null;
  }
};
