import type { Request, Response } from "express";
import fs from "fs";
import os from "os";
import path from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";

import Contact from "../../models/contact.js";
import {
  buildContactUpsertUpdate,
  detectCsvDelimiter,
  importContacts,
  parseContactsCsv,
  stripUtf8Bom,
} from "../contact.js";

vi.mock("../../models/contact.js", () => ({
  default: {
    findOneAndUpdate: vi.fn(),
  },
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
        summary: { imported: 0, updated: 1, errors: 0, details: [] },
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
        summary: { imported: 1, updated: 0, errors: 0, details: [] },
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
  });
});
