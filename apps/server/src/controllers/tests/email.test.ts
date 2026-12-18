import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Unsubscribe from "../../models/unsubscribe.js";
import * as mailingListService from "../../services/mailingListService.js";
import * as mailService from "../../services/mailService.js";
import { sendContactEmail, unsubscribeEmail } from "../email.js";

vi.mock("../../models/unsubscribe.js", () => ({
  default: {
    findOneAndUpdate: vi.fn(),
  },
}));

vi.mock("../../services/mailingListService.js", () => ({
  removeFromMailingList: vi.fn(),
}));

vi.mock("../../services/mailService.js", () => ({
  sendEmail: vi.fn(),
}));

const createMockResponse = () => {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    send: vi.fn().mockReturnThis(),
    locals: {
      logger: {
        error: vi.fn(),
        info: vi.fn(),
        warn: vi.fn(),
      },
    },
  };
  return res as unknown as Response & {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
    send: ReturnType<typeof vi.fn>;
    locals: {
      logger: {
        error: ReturnType<typeof vi.fn>;
        info: ReturnType<typeof vi.fn>;
        warn: ReturnType<typeof vi.fn>;
      };
    };
  };
};

describe("email controller", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    process.env.CONTACT_EMAIL = "contact@amcoeur.org";
    process.env.OVH_MAILING_LIST = "amcoeur";
  });

  describe("sendContactEmail", () => {
    it("returns 400 when contact payload fails Zod validation", async () => {
      const req = {
        body: {
          name: "Dupont",
          firstname: "Jean",
          email: "not-an-email",
          city: "Lyon",
          zipCode: "abc",
          message: "",
        },
      } as unknown as Request;
      const res = createMockResponse();

      await sendContactEmail(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(mailService.sendEmail).not.toHaveBeenCalled();
    });

    it("sends admin email with visitor replyTo and confirmation email on valid payload", async () => {
      vi.mocked(mailService.sendEmail).mockResolvedValue(undefined);

      const req = {
        body: {
          name: "Dupont",
          firstname: "Jean",
          email: "jean.dupont@example.com",
          phone: "",
          city: "Lyon",
          zipCode: "69001",
          message: "Bonjour, je souhaite aider l'association.",
        },
      } as unknown as Request;
      const res = createMockResponse();

      await sendContactEmail(req, res);

      expect(mailService.sendEmail).toHaveBeenCalledTimes(2);
      expect(mailService.sendEmail).toHaveBeenNthCalledWith(
        1,
        expect.objectContaining({
          to: "contact@amcoeur.org",
          replyTo: "jean.dupont@example.com",
          subject: "Demande de contact: Dupont Jean",
          text: expect.stringContaining("Téléphone: Non renseigné"),
        }),
      );
      expect(mailService.sendEmail).toHaveBeenNthCalledWith(
        2,
        expect.objectContaining({
          to: "jean.dupont@example.com",
          replyTo: "contact@amcoeur.org",
        }),
      );
      expect(res.status).toHaveBeenCalledWith(200);
    });
  });

  describe("unsubscribeEmail", () => {
    it("returns 400 for missing or malformed email", async () => {
      const req = {
        body: { email: "invalid-email" },
      } as unknown as Request;
      const res = createMockResponse();

      await unsubscribeEmail(req, res);

      expect(res.status).toHaveBeenCalledWith(400);
      expect(Unsubscribe.findOneAndUpdate).not.toHaveBeenCalled();
    });

    it("persists local opt-out before attempting OVH removal and returns 200 even if OVH fails", async () => {
      vi.mocked(Unsubscribe.findOneAndUpdate).mockResolvedValue({} as never);
      vi.mocked(mailingListService.removeFromMailingList).mockRejectedValue(
        new Error("OVH unavailable"),
      );

      const req = {
        body: { email: "  Alice@Example.COM " },
      } as unknown as Request;
      const res = createMockResponse();

      await unsubscribeEmail(req, res);

      expect(Unsubscribe.findOneAndUpdate).toHaveBeenCalledWith(
        { email: "alice@example.com" },
        { $set: { unsubscribedAt: expect.any(Date) } },
        { upsert: true },
      );
      expect(mailingListService.removeFromMailingList).toHaveBeenCalledWith(
        "amcoeur.org",
        "amcoeur",
        "alice@example.com",
      );
      expect(res.locals.logger.error).toHaveBeenCalled();
      expect(res.status).toHaveBeenCalledWith(200);
    });
  });
});
