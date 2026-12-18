import { beforeEach, describe, expect, it, vi } from "vitest";

import {
  formatSenderAddress,
  isTransientSmtpError,
  OvhSmtpProvider,
  RoutedMailProvider,
} from "../mailService.js";

vi.mock("../../utils/logger.js", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
  },
}));

describe("mailService", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  describe("formatSenderAddress", () => {
    it("formats a raw email with the default display name", () => {
      expect(formatSenderAddress("noreply@amcoeur.org")).toBe(
        "Amcoeur <noreply@amcoeur.org>",
      );
    });

    it("preserves an already formatted sender address", () => {
      expect(formatSenderAddress("Amcoeur Team <noreply@amcoeur.org>")).toBe(
        "Amcoeur Team <noreply@amcoeur.org>",
      );
    });

    it("returns undefined for empty or undefined input", () => {
      expect(formatSenderAddress(undefined)).toBeUndefined();
      expect(formatSenderAddress("   ")).toBeUndefined();
    });
  });

  describe("isTransientSmtpError", () => {
    it("returns true for 4xx SMTP response codes and transient network codes", () => {
      expect(isTransientSmtpError({ responseCode: 421 })).toBe(true);
      expect(isTransientSmtpError({ responseCode: 451 })).toBe(true);
      expect(isTransientSmtpError({ code: "ETIMEDOUT" })).toBe(true);
      expect(isTransientSmtpError({ code: "ECONNECTION" })).toBe(true);
      expect(isTransientSmtpError({ code: "ECONNRESET" })).toBe(true);
      expect(isTransientSmtpError({ code: "ESOCKET" })).toBe(true);
      expect(isTransientSmtpError({ code: "EAI_AGAIN" })).toBe(true);
    });

    it("returns false for permanent 5xx SMTP errors, EAUTH, and unknown values", () => {
      expect(isTransientSmtpError({ responseCode: 550 })).toBe(false);
      expect(isTransientSmtpError({ responseCode: 535, code: "EAUTH" })).toBe(
        false,
      );
      expect(isTransientSmtpError({ code: "EAUTH" })).toBe(false);
      expect(isTransientSmtpError(new Error("Generic error"))).toBe(false);
      expect(isTransientSmtpError(null)).toBe(false);
    });
  });

  describe("OvhSmtpProvider", () => {
    it("formats from address and forwards replyTo and custom headers", async () => {
      const sendMail = vi.fn().mockResolvedValue({ messageId: "ok" });
      const verify = vi.fn().mockResolvedValue(true);

      const provider = new OvhSmtpProvider({
        user: "noreply@amcoeur.org",
        transporter: { sendMail, verify },
      });

      await provider.send({
        to: "recipient@example.com",
        replyTo: "contact@amcoeur.org",
        subject: "Newsletter",
        html: "<p>Hello</p>",
        headers: {
          "List-Unsubscribe": "<https://amcoeur.org/unsubscribe>",
        },
      });

      expect(sendMail).toHaveBeenCalledTimes(1);
      expect(sendMail).toHaveBeenCalledWith({
        to: "recipient@example.com",
        from: "Amcoeur <noreply@amcoeur.org>",
        replyTo: "contact@amcoeur.org",
        subject: "Newsletter",
        html: "<p>Hello</p>",
        headers: {
          "List-Unsubscribe": "<https://amcoeur.org/unsubscribe>",
        },
      });
    });

    it("retries transient SMTP errors with exponential backoff and succeeds on recovery", async () => {
      const transient421 = Object.assign(new Error("Service unavailable"), {
        responseCode: 421,
      });
      const transientTimeout = Object.assign(new Error("Connection timed out"), {
        code: "ETIMEDOUT",
      });

      const sendMail = vi
        .fn()
        .mockRejectedValueOnce(transient421)
        .mockRejectedValueOnce(transientTimeout)
        .mockResolvedValueOnce({ messageId: "recovered" });
      const verify = vi.fn().mockResolvedValue(true);
      const sleep = vi.fn().mockResolvedValue(undefined);

      const provider = new OvhSmtpProvider({
        user: "noreply@amcoeur.org",
        maxRetries: 3,
        baseRetryDelayMs: 500,
        sleep,
        transporter: { sendMail, verify },
      });

      await provider.send({
        to: "recipient@example.com",
        subject: "Retry test",
        text: "Hello",
      });

      expect(sendMail).toHaveBeenCalledTimes(3);
      expect(sleep).toHaveBeenNthCalledWith(1, 500);
      expect(sleep).toHaveBeenNthCalledWith(2, 1000);
    });

    it("does not retry permanent 5xx authentication/rejection errors", async () => {
      const permanent535 = Object.assign(new Error("Invalid login"), {
        responseCode: 535,
        code: "EAUTH",
      });

      const sendMail = vi.fn().mockRejectedValue(permanent535);
      const verify = vi.fn().mockResolvedValue(true);
      const sleep = vi.fn().mockResolvedValue(undefined);

      const provider = new OvhSmtpProvider({
        user: "noreply@amcoeur.org",
        maxRetries: 3,
        baseRetryDelayMs: 500,
        sleep,
        transporter: { sendMail, verify },
      });

      await expect(
        provider.send({
          to: "recipient@example.com",
          subject: "Permanent failure",
          text: "Hello",
        }),
      ).rejects.toThrow(/Erreur lors de l'envoi du mail/);

      expect(sendMail).toHaveBeenCalledTimes(1);
      expect(sleep).not.toHaveBeenCalled();
    });

    it("throws after exhausting all transient retries", async () => {
      const transientSocket = Object.assign(new Error("Socket closed"), {
        code: "ESOCKET",
      });

      const sendMail = vi.fn().mockRejectedValue(transientSocket);
      const verify = vi.fn().mockResolvedValue(true);
      const sleep = vi.fn().mockResolvedValue(undefined);

      const provider = new OvhSmtpProvider({
        user: "noreply@amcoeur.org",
        maxRetries: 2,
        baseRetryDelayMs: 250,
        sleep,
        transporter: { sendMail, verify },
      });

      await expect(
        provider.send({
          to: "recipient@example.com",
          subject: "Exhausted retries",
          text: "Hello",
        }),
      ).rejects.toThrow(/Socket closed/);

      expect(sendMail).toHaveBeenCalledTimes(3);
      expect(sleep).toHaveBeenNthCalledWith(1, 250);
      expect(sleep).toHaveBeenNthCalledWith(2, 500);
    });
  });

  describe("RoutedMailProvider (dual-sender routing)", () => {
    it("routes transactional emails to noreply by default and campaigns to newsletter", async () => {
      const noreplySendMail = vi.fn().mockResolvedValue({ messageId: "nr-1" });
      const newsletterSendMail = vi
        .fn()
        .mockResolvedValue({ messageId: "nl-1" });
      const verify = vi.fn().mockResolvedValue(true);

      const router = new RoutedMailProvider({
        noreply: new OvhSmtpProvider({
          user: "noreply@amcoeur.org",
          transporter: { sendMail: noreplySendMail, verify },
        }),
        newsletter: new OvhSmtpProvider({
          user: "newsletter@amcoeur.org",
          transporter: { sendMail: newsletterSendMail, verify },
        }),
      });

      await router.send({
        to: "visitor@example.com",
        replyTo: "contact@amcoeur.org",
        subject: "Contact confirmation",
        text: "Thank you",
      });

      await router.send({
        senderAccount: "newsletter",
        to: "amcoeur@amcoeur.org",
        replyTo: "contact@amcoeur.org",
        subject: "Monthly newsletter",
        html: "<p>News</p>",
      });

      expect(noreplySendMail).toHaveBeenCalledTimes(1);
      expect(noreplySendMail).toHaveBeenCalledWith({
        to: "visitor@example.com",
        from: "Amcoeur <noreply@amcoeur.org>",
        replyTo: "contact@amcoeur.org",
        subject: "Contact confirmation",
        text: "Thank you",
      });

      expect(newsletterSendMail).toHaveBeenCalledTimes(1);
      expect(newsletterSendMail).toHaveBeenCalledWith({
        to: "amcoeur@amcoeur.org",
        from: "Amcoeur <newsletter@amcoeur.org>",
        replyTo: "contact@amcoeur.org",
        subject: "Monthly newsletter",
        html: "<p>News</p>",
      });
    });
  });
});
