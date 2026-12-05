import jwt from "jsonwebtoken";
import * as client from "openid-client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import {
  createGoogleAuthorizationUrl,
  exchangeGoogleAuthorizationCode,
  resetProviderConfigCache,
  validateRedirectUri,
  verifyMicrosoftIdToken,
} from "../oauthService.js";
import * as redisService from "../redisService.js";

const { mockGetSigningKey } = vi.hoisted(() => ({
  mockGetSigningKey: vi.fn(),
}));

vi.mock("jwks-rsa", () => ({
  default: vi.fn(() => ({
    getSigningKey: mockGetSigningKey,
  })),
}));

vi.mock("jsonwebtoken", () => ({
  default: {
    decode: vi.fn(),
    verify: vi.fn(),
  },
}));

vi.mock("openid-client", () => ({
  discovery: vi.fn(),
  randomPKCECodeVerifier: vi.fn(() => "test-code-verifier"),
  calculatePKCECodeChallenge: vi.fn(async () => "test-code-challenge"),
  randomState: vi.fn(() => "test-state-123"),
  randomNonce: vi.fn(() => "test-nonce-456"),
  buildAuthorizationUrl: vi.fn(
    () =>
      new URL(
        "https://accounts.google.com/o/oauth2/v2/auth?state=test-state-123",
      ),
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

  describe("createGoogleAuthorizationUrl", () => {
    it("generates PKCE S256 + state + nonce and persists state in Redis", async () => {
      vi.stubEnv("NODE_ENV", "production");
      vi.stubEnv("GOOGLE_CLIENT_ID", "google-id");
      vi.stubEnv("GOOGLE_CLIENT_SECRET", "google-secret");
      vi.mocked(client.discovery).mockResolvedValue(fakeConfig);

      const result = await createGoogleAuthorizationUrl(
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

  describe("exchangeGoogleAuthorizationCode", () => {
    it("rejects when cookie state does not match URL state (CSRF protection)", async () => {
      await expect(
        exchangeGoogleAuthorizationCode(
          "https://administration.amcoeur.org/login/redirect?code=abc&state=url-state",
          "different-cookie-state",
        ),
      ).rejects.toThrow(/Invalid or mismatched OAuth state/);
      expect(redisService.consumeOAuthState).not.toHaveBeenCalled();
    });

    it("rejects when state is expired or already consumed", async () => {
      vi.mocked(redisService.consumeOAuthState).mockResolvedValue(null);

      await expect(
        exchangeGoogleAuthorizationCode(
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

      const claims = await exchangeGoogleAuthorizationCode(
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
      expect(claims).toEqual({
        sub: "google-sub-1",
        email: "volunteer@amcoeur.org",
        name: "Jane Doe",
      });
    });
  });

  describe("verifyMicrosoftIdToken", () => {
    it("rejects tokens with an untrusted issuer", async () => {
      vi.stubEnv("MS_CLIENT_ID", "ms-client-id");
      vi.mocked(jwt.decode).mockReturnValue({
        header: { alg: "RS256", kid: "key-1" },
        payload: { iss: "https://evil.example.com/v2.0" },
        signature: "sig",
      });

      await expect(verifyMicrosoftIdToken("fake-token")).rejects.toThrow(
        /Invalid Microsoft token issuer/,
      );
    });

    it("verifies RS256 signature against Microsoft JWKS and returns claims", async () => {
      vi.stubEnv("MS_CLIENT_ID", "ms-client-id");
      const tenantId = "9188040d-6c67-4c5b-b112-36a304b66dad";
      const issuer = `https://login.microsoftonline.com/${tenantId}/v2.0`;

      vi.mocked(jwt.decode).mockReturnValue({
        header: { alg: "RS256", kid: "ms-kid-1" },
        payload: { iss: issuer, tid: tenantId },
        signature: "sig",
      });
      mockGetSigningKey.mockResolvedValue({
        getPublicKey: () => "public-key-pem",
      });
      vi.mocked(jwt.verify).mockReturnValue({
        sub: "ms-sub-1",
        oid: "ms-oid-1",
        email: "admin@amcoeur.org",
        name: "Admin User",
      } as never);

      const claims = await verifyMicrosoftIdToken("valid-ms-token");

      expect(mockGetSigningKey).toHaveBeenCalledWith("ms-kid-1");
      expect(jwt.verify).toHaveBeenCalledWith("valid-ms-token", "public-key-pem", {
        algorithms: ["RS256"],
        audience: "ms-client-id",
        issuer,
      });
      expect(claims).toEqual({
        sub: "ms-sub-1",
        oid: "ms-oid-1",
        email: "admin@amcoeur.org",
        name: "Admin User",
      });
    });
  });
});
