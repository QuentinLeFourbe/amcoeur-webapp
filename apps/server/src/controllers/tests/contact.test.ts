import type { Request, Response } from "express";
import fs from "fs";
import os from "os";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Contact from "../../models/contact.js";
import Unsubscribe from "../../models/unsubscribe.js";
import * as mailingListService from "../../services/mailingListService.js";
import {
  buildContactUpsertUpdate,
  computeContactMailingStatus,
  detectCsvDelimiter,
  getContacts,
  importContacts,
  parseContactsCsv,
  stripUtf8Bom,
  updateContact,
} from "../contact.js";

vi.mock("../../models/contact.js", () => ({
  default: {
    find: vi.fn(),
    findById: vi.fn(),
    findOne: vi.fn(),
    findByIdAndUpdate: vi.fn(),
    findOneAndUpdate: vi.fn(),
  },
}));

vi.mock("../../models/unsubscribe.js", () => ({
  default: {
    find: vi.fn(),
  },
}));

vi.mock("../../services/mailingListService.js", () => ({
  getMailingListSubscribers: vi.fn(),
}));

const createMockResponse = () => {
  const res = {
    status: vi.fn().mockReturnThis(),
    json: vi.fn().mockReturnThis(),
    send: vi.fn().mockReturnThis(),
    locals: {
      logger: {
        info: vi.fn(),
        warn: vi.fn(),
        error: vi.fn(),
      },
    },
  };
  return res as unknown as Response & {
    status: ReturnType<typeof vi.fn>;
    json: ReturnType<typeof vi.fn>;
    send: ReturnType<typeof vi.fn>;
  };
};

const writeTempCsv = (content: string, filename = "contacts.csv"): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "amcoeur-import-test-"));
  const filePath = path.join(dir, filename);
  fs.writeFileSync(filePath, content, "utf8");
  return filePath;
};

describe("contact CSV import helpers & controller", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(Unsubscribe.find).mockReturnValue({
      select: vi.fn().mockResolvedValue([]),
    } as never);
    vi.mocked(mailingListService.getMailingListSubscribers).mockResolvedValue([]);
  });

  describe("stripUtf8Bom & detectCsvDelimiter", () => {
    it("strips leading UTF-8 BOM only", () => {
      expect(stripUtf8Bom("\uFEFFemail;nom")).toBe("email;nom");
      expect(stripUtf8Bom("email;nom")).toBe("email;nom");
    });

    it("detects semicolon, comma, and single-column CSV headers accurately", () => {
      expect(detectCsvDelimiter("email;nom;prenom\na@b.fr;Doe;John")).toBe(";");
      expect(detectCsvDelimiter("email,nom,prenom\na@b.fr,Doe,John")).toBe(",");
      expect(detectCsvDelimiter('"email","nom, complet"\na@b.fr,"Doe, John"')).toBe(",");
      expect(detectCsvDelimiter("email\na@b.fr")).toBe(",");
    });
  });

  describe("buildContactUpsertUpdate", () => {
    it("places only non-empty optional fields in $set and missing fields in $setOnInsert", () => {
      const update = buildContactUpsertUpdate(
        { email: "alice@example.com", ville: "Mont-de-Marsan", nom: "   " },
        "alice@example.com",
      );

      expect(update).toEqual({
        $set: {
          email: "alice@example.com",
          city: "Mont-de-Marsan",
        },
        $setOnInsert: {
          lastName: "",
          firstName: "",
          phone: "",
          zipCode: "",
          address: "",
        },
      });
    });

    it("omits $setOnInsert when all optional fields are provided", () => {
      const update = buildContactUpsertUpdate(
        {
          email: "full@example.com",
          nom: "Dupont",
          prenom: "Alice",
          telephone: "0600000000",
          code_postal: "40000",
          ville: "Mont-de-Marsan",
          adresse: "1 rue des Pins",
        },
        "full@example.com",
      );

      expect(update).toEqual({
        $set: {
          email: "full@example.com",
          lastName: "Dupont",
          firstName: "Alice",
          phone: "0600000000",
          zipCode: "40000",
          city: "Mont-de-Marsan",
          address: "1 rue des Pins",
        },
      });
    });
  });

  describe("parseContactsCsv", () => {
    it("parses UTF-8 BOM CSV with semicolon delimiter", () => {
      const rows = parseContactsCsv("\uFEFFemail;nom;prenom\nalice@example.com;Dupont;Alice");
      expect(rows).toEqual([
        { email: "alice@example.com", nom: "Dupont", prenom: "Alice" },
      ]);
    });

    it("parses comma-delimited CSV", () => {
      const rows = parseContactsCsv("email,nom,prenom\nbob@example.com,Martin,Bob");
      expect(rows).toEqual([
        { email: "bob@example.com", nom: "Martin", prenom: "Bob" },
      ]);
    });

    it("parses single-column email-only CSV", () => {
      const rows = parseContactsCsv("email\nalice@example.com\nbob@example.com");
      expect(rows).toEqual([
        { email: "alice@example.com" },
        { email: "bob@example.com" },
      ]);
    });
  });

  describe("importContacts", () => {
    it("preserves existing contact fields on partial single-column email CSV upsert", async () => {
      const filePath = writeTempCsv("email\nAlice@Example.com\n");
      vi.mocked(Contact.findOneAndUpdate).mockResolvedValue({
        lastErrorObject: { updatedExisting: true },
      } as never);

      const req = {
        file: { path: filePath, originalname: "emails.csv" },
      } as unknown as Request;
      const res = createMockResponse();

      await importContacts(req, res);

      expect(Contact.findOneAndUpdate).toHaveBeenCalledWith(
        { email: "alice@example.com" },
        {
          $set: { email: "alice@example.com" },
          $setOnInsert: {
            lastName: "",
            firstName: "",
            phone: "",
            zipCode: "",
            city: "",
            address: "",
          },
        },
        { upsert: true, new: true, includeResultMetadata: true },
      );
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        message: "Importation terminée",
        summary: {
          imported: 0,
          updated: 1,
          errors: 0,
          blacklistedCount: 0,
          blacklistedEmails: [],
          details: [],
        },
      });
      expect(fs.existsSync(filePath)).toBe(false);
    });

    it("imports comma-delimited CSV with UTF-8 BOM without header mismatch", async () => {
      const filePath = writeTempCsv(
        "\uFEFFemail,nom,prenom,ville\nbob@example.com,Martin,Bob,Dax\n",
      );
      vi.mocked(Contact.findOneAndUpdate).mockResolvedValue({
        lastErrorObject: { updatedExisting: false },
      } as never);

      const req = {
        file: { path: filePath, originalname: "export-excel.csv" },
      } as unknown as Request;
      const res = createMockResponse();

      await importContacts(req, res);

      expect(Contact.findOneAndUpdate).toHaveBeenCalledWith(
        { email: "bob@example.com" },
        {
          $set: {
            email: "bob@example.com",
            lastName: "Martin",
            firstName: "Bob",
            city: "Dax",
          },
          $setOnInsert: {
            phone: "",
            zipCode: "",
            address: "",
          },
        },
        { upsert: true, new: true, includeResultMetadata: true },
      );
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        message: "Importation terminée",
        summary: {
          imported: 1,
          updated: 0,
          errors: 0,
          blacklistedCount: 0,
          blacklistedEmails: [],
          details: [],
        },
      });
    });

    it("imports semicolon-delimited CSV and reports invalid rows without aborting valid rows", async () => {
      const filePath = writeTempCsv(
        "\uFEFFemail;nom;prenom\nclaire@example.com;Durand;Claire\nnot-an-email;Bad;Row\n;Missing;Email\n",
      );
      vi.mocked(Contact.findOneAndUpdate).mockResolvedValue({
        lastErrorObject: { updatedExisting: false },
      } as never);

      const req = {
        file: { path: filePath, originalname: "semi.csv" },
      } as unknown as Request;
      const res = createMockResponse();

      await importContacts(req, res);

      expect(Contact.findOneAndUpdate).toHaveBeenCalledTimes(1);
      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        message: "Importation terminée",
        summary: {
          imported: 1,
          updated: 0,
          errors: 2,
          blacklistedCount: 0,
          blacklistedEmails: [],
          details: [
            {
              row: 3,
              email: "not-an-email",
              error: "Format d'email invalide (ex: exemple@domaine.com)",
            },
            {
              row: 4,
              error: "Email manquant ou colonne 'email' non trouvée",
            },
          ],
        },
      });
    });

    it("reports blacklisted contacts found in Unsubscribes during import", async () => {
      vi.mocked(Unsubscribe.find).mockReturnValue({
        select: vi.fn().mockResolvedValue([{ email: "optout@example.com" }]),
      } as never);
      const filePath = writeTempCsv(
        "email,nom\noptout@example.com,Dupont\nok@example.com,Martin\n",
      );
      vi.mocked(Contact.findOneAndUpdate).mockResolvedValue({
        lastErrorObject: { updatedExisting: false },
      } as never);

      const req = {
        file: { path: filePath, originalname: "mixed.csv" },
      } as unknown as Request;
      const res = createMockResponse();

      await importContacts(req, res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        message: "Importation terminée",
        summary: {
          imported: 2,
          updated: 0,
          errors: 0,
          blacklistedCount: 1,
          blacklistedEmails: ["optout@example.com"],
          details: [],
        },
      });
    });
  });

  describe("getContacts mailing status enrichment & filtering", () => {
    it("enriches contacts with mailingStatus, computes counts, and filters by status", async () => {
      expect(
        computeContactMailingStatus(
          "a@example.com",
          new Set(["a@example.com"]),
          new Set(["a@example.com"]),
        ),
      ).toBe("unsubscribed");

      vi.mocked(Contact.find).mockReturnValue({
        sort: vi.fn().mockResolvedValue([
          { _id: "1", email: "ovh@example.com", firstName: "Alice" },
          { _id: "2", email: "pending@example.com", firstName: "Bob" },
          { _id: "3", email: "unsub@example.com", firstName: "Claire" },
        ]),
      } as never);
      vi.mocked(Unsubscribe.find).mockReturnValue({
        select: vi.fn().mockResolvedValue([{ email: "unsub@example.com" }]),
      } as never);
      vi.mocked(mailingListService.getMailingListSubscribers).mockResolvedValue([
        "ovh@example.com",
        "unsub@example.com",
      ]);

      const req = {
        query: { page: "1", limit: "20", status: "pending_sync" },
      } as unknown as Request;
      const res = createMockResponse();

      await getContacts(req, res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith({
        data: [
          {
            _id: "2",
            email: "pending@example.com",
            firstName: "Bob",
            mailingStatus: "pending_sync",
          },
        ],
        counts: {
          all: 3,
          subscribed_ovh: 1,
          pending_sync: 1,
          unsubscribed: 1,
        },
        ovhStatusAvailable: true,
        pagination: { total: 1, page: 1, limit: 20, pages: 1 },
      });
    });

    it("degrades gracefully with ovhStatusAvailable=false if OVH fails", async () => {
      vi.mocked(Contact.find).mockReturnValue({
        sort: vi.fn().mockResolvedValue([{ _id: "1", email: "a@example.com" }]),
      } as never);
      vi.mocked(mailingListService.getMailingListSubscribers).mockRejectedValue(
        new Error("OVH unreachable"),
      );

      const req = { query: {} } as unknown as Request;
      const res = createMockResponse();

      await getContacts(req, res);

      expect(res.status).toHaveBeenCalledWith(200);
      expect(res.json).toHaveBeenCalledWith(
        expect.objectContaining({
          ovhStatusAvailable: false,
          data: [expect.objectContaining({ mailingStatus: "pending_sync" })],
        }),
      );
    });
  });

  describe("updateContact (PATCH /api/contacts/:id)", () => {
    it("updates all contact fields with normalized email", async () => {
      vi.mocked(Contact.findById).mockResolvedValue({
        _id: "c1",
        email: "old@example.com",
      } as never);
      vi.mocked(Contact.findOne).mockResolvedValue(null as never);
      vi.mocked(Contact.findByIdAndUpdate).mockResolvedValue({
        _id: "c1",
        email: "new@example.com",
        firstName: "Alice",
        lastName: "Dupont",
        phone: "0600000000",
        zipCode: "40000",
        city: "Mont-de-Marsan",
        address: "1 rue des Pins",
      } as never);

      const req = {
        params: { id: "c1" },
        body: {
          email: " New@Example.COM ",
          firstName: "Alice",
          lastName: "Dupont",
          phone: "0600000000",
          zipCode: "40000",
          city: "Mont-de-Marsan",
          address: "1 rue des Pins",
        },
      } as unknown as Request;
      const res = createMockResponse();

      await updateContact(req, res);

      expect(Contact.findOne).toHaveBeenCalledWith({
        email: "new@example.com",
        _id: { $ne: "c1" },
      });
      expect(Contact.findByIdAndUpdate).toHaveBeenCalledWith(
        "c1",
        {
          $set: {
            email: "new@example.com",
            firstName: "Alice",
            lastName: "Dupont",
            phone: "0600000000",
            zipCode: "40000",
            city: "Mont-de-Marsan",
            address: "1 rue des Pins",
          },
        },
        { new: true },
      );
      expect(res.status).toHaveBeenCalledWith(200);
    });

    it("returns 409 when updating to an email already used by another contact", async () => {
      vi.mocked(Contact.findById).mockResolvedValue({
        _id: "c1",
        email: "old@example.com",
      } as never);
      vi.mocked(Contact.findOne).mockResolvedValue({
        _id: "c2",
        email: "taken@example.com",
      } as never);

      const req = {
        params: { id: "c1" },
        body: { email: "taken@example.com" },
      } as unknown as Request;
      const res = createMockResponse();

      await updateContact(req, res);

      expect(res.status).toHaveBeenCalledWith(409);
      expect(Contact.findByIdAndUpdate).not.toHaveBeenCalled();
    });

    it("returns 404 when contact does not exist and 400 on invalid email", async () => {
      vi.mocked(Contact.findById).mockResolvedValue(null as never);

      const res404 = createMockResponse();
      await updateContact(
        { params: { id: "missing" }, body: { city: "Dax" } } as unknown as Request,
        res404,
      );
      expect(res404.status).toHaveBeenCalledWith(404);

      const res400 = createMockResponse();
      await updateContact(
        { params: { id: "c1" }, body: { email: "bad-email" } } as unknown as Request,
        res400,
      );
      expect(res400.status).toHaveBeenCalledWith(400);
    });
  });
});
