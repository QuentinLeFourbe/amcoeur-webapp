import crypto from "crypto";
import jwt, { type JwtPayload } from "jsonwebtoken";
import jwksClient from "jwks-rsa";
import * as client from "openid-client";

import { consumeOAuthState, saveOAuthState } from "./redisService.js";

export type OAuthUserClaims = {
  sub: string;
  oid?: string;
  email?: string;
  name?: string;
};

const GOOGLE_ISSUER_URL = "https://accounts.google.com";
const MICROSOFT_JWKS_URI =
  "https://login.microsoftonline.com/common/discovery/v2.0/keys";
const MICROSOFT_ISSUER_PATTERN =
  /^https:\/\/login\.microsoftonline\.com\/[0-9a-f-]+\/v2\.0$/i;

const CONFIG_CACHE_TTL_MS = 60 * 60 * 1000; // 1 hour
let googleConfigCache:
  | { config: client.Configuration; expiresAt: number }
  | undefined;

const microsoftJwksClient = jwksClient({
  jwksUri: MICROSOFT_JWKS_URI,
  cache: true,
  rateLimit: true,
});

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

const getGoogleConfig = async (): Promise<client.Configuration> => {
  if (googleConfigCache && googleConfigCache.expiresAt > Date.now()) {
    return googleConfigCache.config;
  }

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) {
    throw new Error(
      "Missing GOOGLE_CLIENT_ID or GOOGLE_CLIENT_SECRET environment variable",
    );
  }

  const config = await client.discovery(
    new URL(GOOGLE_ISSUER_URL),
    clientId,
    clientSecret,
  );

  googleConfigCache = {
    config,
    expiresAt: Date.now() + CONFIG_CACHE_TTL_MS,
  };

  return config;
};

export const resetProviderConfigCache = () => {
  googleConfigCache = undefined;
};

const safeCompare = (a: string, b: string): boolean => {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) {
    return false;
  }
  return crypto.timingSafeEqual(bufA, bufB);
};

/**
 * Génère une URL d'autorisation Google OIDC (PKCE S256 + state + nonce) côté BFF.
 */
export const createGoogleAuthorizationUrl = async (
  redirectUri: string,
): Promise<{ url: string; state: string }> => {
  const safeRedirectUri = validateRedirectUri(redirectUri);
  const config = await getGoogleConfig();

  const codeVerifier = client.randomPKCECodeVerifier();
  const codeChallenge = await client.calculatePKCECodeChallenge(codeVerifier);
  const state = client.randomState();
  const nonce = client.randomNonce();

  await saveOAuthState(state, {
    provider: "google",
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

/**
 * Échange le code d'autorisation Google côté serveur (avec GOOGLE_CLIENT_SECRET + PKCE).
 */
export const exchangeGoogleAuthorizationCode = async (
  callbackUrl: string,
  expectedCookieState: string | undefined,
): Promise<OAuthUserClaims> => {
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
  if (!storedState || storedState.provider !== "google") {
    throw new Error("OAuth state expired or already consumed");
  }

  const expectedRedirect = validateRedirectUri(storedState.redirectUri);
  const actualRedirect = `${parsedUrl.origin}${parsedUrl.pathname}`;
  if (actualRedirect !== expectedRedirect) {
    throw new Error("Callback redirect URI mismatch");
  }

  const config = await getGoogleConfig();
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
    sub: claims.sub,
    email: typeof claims.email === "string" ? claims.email : undefined,
    name: typeof claims.name === "string" ? claims.name : undefined,
  };
};

/**
 * Vérifie cryptographiquement un ID Token Microsoft obtenu par le client SPA via PKCE.
 */
export const verifyMicrosoftIdToken = async (
  idToken: string,
): Promise<OAuthUserClaims> => {
  const clientId = process.env.MS_CLIENT_ID;
  if (!clientId) {
    throw new Error("Missing MS_CLIENT_ID environment variable");
  }

  const decoded = jwt.decode(idToken, { complete: true });
  if (
    !decoded ||
    typeof decoded === "string" ||
    !decoded.header.kid ||
    typeof decoded.payload === "string"
  ) {
    throw new Error("Invalid Microsoft ID token");
  }

  const payload = decoded.payload as JwtPayload;
  if (!payload.iss || !MICROSOFT_ISSUER_PATTERN.test(payload.iss)) {
    throw new Error("Invalid Microsoft token issuer");
  }

  if (
    typeof payload.tid === "string" &&
    payload.iss.toLowerCase() !==
      `https://login.microsoftonline.com/${payload.tid.toLowerCase()}/v2.0`
  ) {
    throw new Error("Microsoft token issuer/tenant mismatch");
  }

  const signingKey = await microsoftJwksClient.getSigningKey(decoded.header.kid);
  const verified = jwt.verify(idToken, signingKey.getPublicKey(), {
    algorithms: ["RS256"],
    audience: clientId,
    issuer: payload.iss,
  }) as JwtPayload;

  if (typeof verified.sub !== "string") {
    throw new Error("Missing subject claim in Microsoft ID token");
  }

  return {
    sub: verified.sub,
    oid: typeof verified.oid === "string" ? verified.oid : undefined,
    email:
      typeof verified.email === "string"
        ? verified.email
        : typeof verified.preferred_username === "string"
          ? verified.preferred_username
          : undefined,
    name: typeof verified.name === "string" ? verified.name : undefined,
  };
};
