import * as client from "openid-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createAuthorizationUrl,
  exchangeAuthorizationCode,
  resetProviderConfigCache,
  validateRedirectUri,
} from "../oauthService.js";
import * as redisService from "../redisService.js";

vi.mock("openid-client", () => ({
  discovery: vi.fn(),
  None: vi.fn(() => vi.fn()),
  randomPKCECodeVerifier: vi.fn(() => "test-code-verifier"),
  calculatePKCECodeChallenge: vi.fn(async () => "test-code-challenge"),
  randomState: vi.fn(() => "test-state-123"),
  randomNonce: vi.fn(() => "test-nonce-456"),
  buildAuthorizationUrl: vi.fn(
    () => new URL("https://accounts.google.com/o/oauth2/v2/auth?state=test-state-123"),
  ),
  authorizationCodeGrant: vi.fn(),
}));

vi.mock("../redisService.js", () => ({
  saveOAuthState: vi.fn(),
  consumeOAuthState: vi.fn(),
}));

describe("oauthService", () => {
  const fakeConfig = {} as client.Configuration;

  beforeEach(() => {
    vi.clearAllMocks();
    vi.unstubAllEnvs();
    resetProviderConfigCache();
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  describe("validateRedirectUri", () => {
    it("accepts production backoffice redirect URI in production", () => {
      vi.stubEnv("NODE_ENV", "production");
      expect(
        validateRedirectUri("https://administration.amcoeur.org/login/redirect"),
      ).toBe("https://administration.amcoeur.org/login/redirect");
    });

    it("accepts localhost:3002 redirect URI in development", () => {
      vi.stubEnv("NODE_ENV", "development");
      expect(validateRedirectUri("http://localhost:3002/login/redirect")).toBe(
        "http://localhost:3002/login/redirect",
      );
    });

    it("accepts custom BACKOFFICE_URL origin", () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("BACKOFFICE_URL", "https://preview.amcoeur.org");
      expect(
        validateRedirectUri("https://preview.amcoeur.org/login/redirect"),
      ).toBe("https://preview.amcoeur.org/login/redirect");
    });

    it("rejects untrusted redirect URI origins", () => {
      vi.stubEnv("NODE_ENV", "production");
      expect(() =>
        validateRedirectUri("https://evil.example.com/login/redirect"),
      ).toThrow(/Untrusted redirect URI origin/);
    });

    it("rejects unexpected redirect paths", () => {
      vi.stubEnv("NODE_ENV", "production");
      expect(() =>
        validateRedirectUri("https://administration.amcoeur.org/other"),
      ).toThrow(/Invalid redirect URI path/);
    });
  });

  describe("createAuthorizationUrl", () => {
    it("generates PKCE S256 + state + nonce and persists state in Redis", async () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("GOOGLE_CLIENT_ID", "google-id");
      vi.stubEnv("GOOGLE_CLIENT_SECRET", "google-secret");
      vi.mocked(client.discovery).mockResolvedValue(fakeConfig);

      const result = await createAuthorizationUrl(
        "google",
        "https://administration.amcoeur.org/login/redirect",
      );

      expect(client.discovery).toHaveBeenCalledWith(
        new URL("https://accounts.google.com"),
        "google-id",
        "google-secret",
      );
      expect(redisService.saveOAuthState).toHaveBeenCalledWith("test-state-123", {
        provider: "google",
        codeVerifier: "test-code-verifier",
        nonce: "test-nonce-456",
        redirectUri: "https://administration.amcoeur.org/login/redirect",
      });
      expect(client.buildAuthorizationUrl).toHaveBeenCalledWith(fakeConfig, {
        redirect_uri: "https://administration.amcoeur.org/login/redirect",
        scope: "openid profile email",
        code_challenge: "test-code-challenge",
        code_challenge_method: "S256",
        state: "test-state-123",
        nonce: "test-nonce-456",
      });
      expect(result).toEqual({
        url: "https://accounts.google.com/o/oauth2/v2/auth?state=test-state-123",
        state: "test-state-123",
      });
    });
  });

  describe("exchangeAuthorizationCode", () => {
    it("rejects when cookie state does not match URL state (CSRF protection)", async () => {
      await expect(
        exchangeAuthorizationCode(
          "https://administration.amcoeur.org/login/redirect?code=abc&state=url-state",
          "different-cookie-state",
        ),
      ).rejects.toThrow(/Invalid or mismatched OAuth state/);
      expect(redisService.consumeOAuthState).not.toHaveBeenCalled();
    });

    it("rejects when state is expired or already consumed", async () => {
      vi.mocked(redisService.consumeOAuthState).mockResolvedValue(null);

      await expect(
        exchangeAuthorizationCode(
          "https://administration.amcoeur.org/login/redirect?code=abc&state=same-state",
          "same-state",
        ),
      ).rejects.toThrow(/OAuth state expired or already consumed/);
    });

    it("exchanges code with PKCE + state + nonce checks and returns claims", async () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("GOOGLE_CLIENT_ID", "google-id");
      vi.stubEnv("GOOGLE_CLIENT_SECRET", "google-secret");
      vi.mocked(client.discovery).mockResolvedValue(fakeConfig);
      vi.mocked(redisService.consumeOAuthState).mockResolvedValue({
        provider: "google",
        codeVerifier: "stored-verifier",
        nonce: "stored-nonce",
        redirectUri: "https://administration.amcoeur.org/login/redirect",
      });
      vi.mocked(client.authorizationCodeGrant).mockResolvedValue({
        claims: () => ({
          sub: "google-sub-1",
          email: "volunteer@amcoeur.org",
          name: "Jane Doe",
        }),
      } as unknown as Awaited<ReturnType<typeof client.authorizationCodeGrant>>);

      const result = await exchangeAuthorizationCode(
        "https://administration.amcoeur.org/login/redirect?code=auth-code&state=valid-state",
        "valid-state",
      );

      expect(client.authorizationCodeGrant).toHaveBeenCalledWith(
        fakeConfig,
        new URL(
          "https://administration.amcoeur.org/login/redirect?code=auth-code&state=valid-state",
        ),
        {
          pkceCodeVerifier: "stored-verifier",
          expectedState: "valid-state",
          expectedNonce: "stored-nonce",
          idTokenExpected: true,
        },
      );
      expect(result).toEqual({
        provider: "google",
        claims: {
          sub: "google-sub-1",
          oid: undefined,
          email: "volunteer@amcoeur.org",
          name: "Jane Doe",
        },
      });
    });
  });
});
