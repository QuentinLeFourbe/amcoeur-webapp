import { UserClientData } from "@amcoeur/types";
import axios from "axios";
import * as client from "openid-client";
import { redirect } from "react-router";

import { queryClient } from "../api/queryClient";
import { getCurrentUser } from "../api/users";

export type OAuthProvider = "google" | "microsoft";

const MICROSOFT_ENDPOINT = "https://login.microsoftonline.com/common/v2.0";
const MS_PKCE_VERIFIER_KEY = "ms_pkce_code_verifier";
const MS_STATE_KEY = "ms_oauth_state";
const MS_NONCE_KEY = "ms_oauth_nonce";

const clearMicrosoftSessionState = () => {
  sessionStorage.removeItem(MS_PKCE_VERIFIER_KEY);
  sessionStorage.removeItem(MS_STATE_KEY);
  sessionStorage.removeItem(MS_NONCE_KEY);
};

const getMicrosoftConfig = async (clientId: string) =>
  client.discovery(
    new URL(MICROSOFT_ENDPOINT),
    clientId,
    undefined,
    client.None(),
  );

/**
 * Génère l'URL de connexion OAuth :
 * - Google : flow BFF serveur (PKCE + state + nonce, client_secret côté serveur)
 * - Microsoft : flow PKCE SPA navigateur (compatible App Registration SPA Azure, sans secret)
 */
export const getOAuthLoginUrl = async (
  provider: OAuthProvider,
  redirectUri = `${window.location.origin}/login/redirect`,
): Promise<string> => {
  if (provider === "google") {
    clearMicrosoftSessionState();
    const { data } = await axios.get<{ url: string }>("/api/auth/google/url", {
      params: { redirectUri },
    });
    return data.url;
  }

  const clientId = import.meta.env.VITE_MS_CLIENT_ID;
  if (!clientId) {
    throw new Error("Missing VITE_MS_CLIENT_ID");
  }

  const codeVerifier = client.randomPKCECodeVerifier();
  const codeChallenge = await client.calculatePKCECodeChallenge(codeVerifier);
  const state = client.randomState();
  const nonce = client.randomNonce();

  sessionStorage.setItem(MS_PKCE_VERIFIER_KEY, codeVerifier);
  sessionStorage.setItem(MS_STATE_KEY, state);
  sessionStorage.setItem(MS_NONCE_KEY, nonce);

  const config = await getMicrosoftConfig(clientId);
  const url = client.buildAuthorizationUrl(config, {
    redirect_uri: redirectUri,
    scope: "openid profile email",
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    state,
    nonce,
  });

  return url.toString();
};

/**
 * Termine le callback OAuth sur `/login/redirect` :
 * - Si un PKCE Microsoft est en cours : échange le code en SPA puis ouvre la session HttpOnly via `POST /api/auth/microsoft`.
 * - Sinon : délègue le callback Google au backend BFF via `POST /api/auth/google/callback`.
 */
export const completeOAuthCallback = async (
  callbackUrl: string,
): Promise<UserClientData> => {
  const codeVerifier = sessionStorage.getItem(MS_PKCE_VERIFIER_KEY);
  const expectedState = sessionStorage.getItem(MS_STATE_KEY);
  const expectedNonce = sessionStorage.getItem(MS_NONCE_KEY);

  if (codeVerifier && expectedState && expectedNonce) {
    clearMicrosoftSessionState();
    const clientId = import.meta.env.VITE_MS_CLIENT_ID;
    if (!clientId) {
      throw new Error("Missing VITE_MS_CLIENT_ID");
    }

    const config = await getMicrosoftConfig(clientId);
    const tokenResponse = await client.authorizationCodeGrant(
      config,
      new URL(callbackUrl),
      {
        pkceCodeVerifier: codeVerifier,
        expectedState,
        expectedNonce,
        idTokenExpected: true,
      },
    );

    const idToken = tokenResponse.id_token;
    if (!idToken) {
      throw new Error("Missing Microsoft ID token");
    }

    const { data } = await axios.post<{ user: UserClientData }>(
      "/api/auth/microsoft",
      { idToken },
    );
    return data.user;
  }

  const { data } = await axios.post<{ user: UserClientData }>(
    "/api/auth/google/callback",
    { callbackUrl },
  );
  return data.user;
};

const CURRENT_USER_STALE_TIME_MS = 10_000;

export const userMustBeAuthedLoader = async () => {
  try {
    const result = await queryClient.ensureQueryData({
      queryKey: ["currentUser"],
      queryFn: getCurrentUser,
      staleTime: CURRENT_USER_STALE_TIME_MS,
      retry: false,
    });
    if (!result.data) {
      return redirect("/login");
    }
    return null;
  } catch {
    return redirect("/login");
  }
};

export const userMustNotBeAuthedLoader = async () => {
  try {
    const result = await queryClient.ensureQueryData({
      queryKey: ["currentUser"],
      queryFn: getCurrentUser,
      staleTime: CURRENT_USER_STALE_TIME_MS,
      retry: false,
    });
    if (result.data) {
      return redirect("/");
    }
    return null;
  } catch {
    return null;
  }
};
