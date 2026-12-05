import crypto from "crypto";
import * as client from "openid-client";

import {
  consumeOAuthState,
  type OAuthProvider,
  saveOAuthState,
} from "./redisService.js";

export type OAuthUserClaims = {
  sub: string;
  oid?: string;
  email?: string;
  name?: string;
};

const PROVIDER_ENDPOINTS: Record<OAuthProvider, string> = {
  google: "https://accounts.google.com",
  microsoft: "https://login.microsoftonline.com/common/v2.0",
};

const CONFIG_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
const configCache = new Map<
  OAuthProvider,
  { config: client.Configuration; expiresAt: number }
>();

export const getAllowedBackofficeOrigins = (): string[] => {
  const origins =
    process.env.NODE_ENV === "development"
      ? ["http://localhost:3002", "http://localhost:8888"]
      : ["https://administration.amcoeur.org"];

  if (process.env.BACKOFFICE_URL) {
    try {
      const normalized = new URL(process.env.BACKOFFICE_URL).origin;
      if (!origins.includes(normalized)) {
        origins.push(normalized);
      }
    } catch {
      // Ignore malformed BACKOFFICE_URL
    }
  }

  return origins;
};

export const validateRedirectUri = (redirectUri: string): string => {
  let parsed: URL;
  try {
    parsed = new URL(redirectUri);
  } catch {
    throw new Error("Invalid redirect URI");
  }

  const allowedOrigins = getAllowedBackofficeOrigins();
  if (!allowedOrigins.includes(parsed.origin)) {
    throw new Error(`Untrusted redirect URI origin: ${parsed.origin}`);
  }

  if (parsed.pathname !== "/login/redirect") {
    throw new Error(`Invalid redirect URI path: ${parsed.pathname}`);
  }

  return `${parsed.origin}${parsed.pathname}`;
};

const getProviderConfig = async (
  provider: OAuthProvider,
): Promise<client.Configuration> => {
  const cached = configCache.get(provider);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.config;
  }

  let config: client.Configuration;

  if (provider === "google") {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    if (!clientId || !clientSecret) {
      throw new Error(
        "Missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET environment variable",
      );
    }
    config = await client.discovery(
      new URL(PROVIDER_ENDPOINTS.google),
      clientId,
      clientSecret,
    );
  } else {
    const clientId = process.env.MS_CLIENT_ID;
    const clientSecret = process.env.MS_CLIENT_SECRET;
    if (!clientId) {
      throw new Error("Missing MS_CLIENT_ID environment variable");
    }
    config = clientSecret
      ? await client.discovery(
          new URL(PROVIDER_ENDPOINTS.microsoft),
          clientId,
          clientSecret,
        )
      : await client.discovery(
          new URL(PROVIDER_ENDPOINTS.microsoft),
          clientId,
          undefined,
          client.None(),
        );
  }

  configCache.set(provider, {
    config,
    expiresAt: Date.now() + CONFIG_CACHE_TTL_MS,
  });

  return config;
};

export const resetProviderConfigCache = () => {
  configCache.clear();
};

const safeCompare = (a: string, b: string): boolean => {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
};

export const createAuthorizationUrl = async (
  provider: OAuthProvider,
  redirectUri: string,
): Promise<{ url: string; state: string }> => {
  const safeRedirectUri = validateRedirectUri(redirectUri);
  const config = await getProviderConfig(provider);

  const codeVerifier = client.randomPKCECodeVerifier();
  const codeChallenge = await client.calculatePKCECodeChallenge(codeVerifier);
  const state = client.randomState();
  const nonce = client.randomNonce();

  await saveOAuthState(state, {
    provider,
    codeVerifier,
    nonce,
    redirectUri: safeRedirectUri,
  });

  const authorizationUrl = client.buildAuthorizationUrl(config, {
    redirect_uri: safeRedirectUri,
    scope: "openid profile email",
    code_challenge: codeChallenge,
    code_challenge_method: "S256",
    state,
    nonce,
  });

  return {
    url: authorizationUrl.toString(),
    state,
  };
};

export const exchangeAuthorizationCode = async (
  callbackUrl: string,
  expectedCookieState: string | undefined,
): Promise<{ provider: OAuthProvider; claims: OAuthUserClaims }> => {
  let parsedUrl: URL;
  try {
    parsedUrl = new URL(callbackUrl);
  } catch {
    throw new Error("Invalid callback URL");
  }

  const urlState = parsedUrl.searchParams.get("state");
  if (!urlState || !expectedCookieState || !safeCompare(urlState, expectedCookieState)) {
    throw new Error("Invalid or mismatched OAuth state");
  }

  const storedState = await consumeOAuthState(urlState);
  if (!storedState) {
    throw new Error("OAuth state expired or already consumed");
  }

  const expectedRedirect = validateRedirectUri(storedState.redirectUri);
  const actualRedirect = `${parsedUrl.origin}${parsedUrl.pathname}`;
  if (actualRedirect !== expectedRedirect) {
    throw new Error("Callback redirect URI mismatch");
  }

  const config = await getProviderConfig(storedState.provider);
  const tokenResponse = await client.authorizationCodeGrant(config, parsedUrl, {
    pkceCodeVerifier: storedState.codeVerifier,
    expectedState: urlState,
    expectedNonce: storedState.nonce,
    idTokenExpected: true,
  });

  const claims = tokenResponse.claims();
  if (!claims || typeof claims.sub !== "string") {
    throw new Error("Missing ID token claims in OAuth response");
  }

  return {
    provider: storedState.provider,
    claims: {
      sub: claims.sub,
      oid: typeof claims.oid === "string" ? claims.oid : undefined,
      email: typeof claims.email === "string" ? claims.email : undefined,
      name: typeof claims.name === "string" ? claims.name : undefined,
    },
  };
};
