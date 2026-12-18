import type {
  Contact as ContactType,
  ContactImportSummary,
  ContactMailingStatus,
  ContactMailingStatusCounts,
  ContactMailingStatusFilter,
  EnrichedContact,
  PaginatedContactsResponse,
} from "@amcoeur/types";
import { updateContactSchema } from "@amcoeur/types";
import type { Request, Response } from "express";
import fs from "fs";
import Papa from "papaparse";
import XLSX from "xlsx";

import Contact from "../models/contact.js";
import Unsubscribe from "../models/unsubscribe.js";
import { getMailingListSubscribers } from "../services/mailingListService.js";

const normalizeEmail = (email: string): string => email.toLowerCase().trim();

const escapeRegex = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/**
 * Normalizes query filter parameter for contact mailing status.
 */
export const normalizeContactStatusFilter = (
  raw: unknown,
): ContactMailingStatusFilter => {
  if (typeof raw !== "string") {
    return "all";
  }
  const value = raw.trim().toLowerCase();
  if (
    value === "subscribed_ovh" ||
    value === "pending_sync" ||
    value === "unsubscribed"
  ) {
    return value;
  }
  return "all";
};

/**
 * Computes a local contact's cross-referenced mailing status against Unsubscribes and OVH.
 */
export const computeContactMailingStatus = (
  email: string,
  ovhSet: Set<string>,
  unsubscribedSet: Set<string>,
): ContactMailingStatus => {
  const normalized = normalizeEmail(email);
  if (unsubscribedSet.has(normalized)) {
    return "unsubscribed";
  }
  if (ovhSet.has(normalized)) {
    return "subscribed_ovh";
  }
  return "pending_sync";
};

// Simple email format validation (must contain @ and a domain extension)
const isValidEmail = (email: string) => {
  const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
  return emailRegex.test(email);
};

/**
 * Strips a leading UTF-8 BOM (`\uFEFF`) commonly emitted by Excel CSV exports.
 */
export const stripUtf8Bom = (content: string): string =>
  content.replace(/^\uFEFF/, "");

/**
 * Detects whether a CSV uses semicolon or comma as delimiter by inspecting
 * unquoted separator characters on the first non-empty (header) line.
 * Falls back to `","` for single-column files so PapaParse never fails auto-detection.
 */
export const detectCsvDelimiter = (content: string): "," | ";" => {
  const firstLine = content
    .split(/\r?\n/)
    .find((line) => line.trim().length > 0);
  if (!firstLine) {
    return ",";
  }

  let inQuotes = false;
  let semicolonCount = 0;
  let commaCount = 0;

  for (let i = 0; i < firstLine.length; i++) {
    const ch = firstLine[i];
    if (ch === '"') {
      if (inQuotes && firstLine[i + 1] === '"') {
        i++;
      } else {
        inQuotes = !inQuotes;
      }
      continue;
    }
    if (!inQuotes) {
      if (ch === ";") {
        semicolonCount++;
      } else if (ch === ",") {
        commaCount++;
      }
    }
  }

  return semicolonCount > commaCount ? ";" : ",";
};

/**
 * Parses CSV content with UTF-8 BOM removal and automatic `,` / `;` delimiter detection.
 */
export const parseContactsCsv = (
  rawContent: string,
): Record<string, unknown>[] => {
  const cleanContent = stripUtf8Bom(rawContent);
  const delimiter = detectCsvDelimiter(cleanContent);
  const result = Papa.parse<Record<string, unknown>>(cleanContent, {
    header: true,
    skipEmptyLines: true,
    delimiter,
  });
  return result.data;
};

const OPTIONAL_CONTACT_FIELD_VARIANTS = {
  lastName: ["nom", "lastname", "last name", "nom de famille"],
  firstName: ["prenom", "prénom", "firstname", "first name"],
  phone: ["telephone", "téléphone", "phone", "tel"],
  zipCode: ["code_postal", "cp", "zipcode", "zip code", "zip"],
  city: ["ville", "city", "commune"],
  address: ["adresse", "address"],
} as const;

type OptionalContactField = keyof typeof OPTIONAL_CONTACT_FIELD_VARIANTS;

/**
 * Case-insensitive, BOM-safe row value lookup across header aliases.
 */
const getRowValue = (
  row: Record<string, unknown>,
  variants: readonly string[],
): unknown => {
  const key = Object.keys(row).find((k) =>
    variants.includes(stripUtf8Bom(k).toLowerCase().trim()),
  );
  return key ? row[key] : undefined;
};

/**
 * Builds a MongoDB upsert update document that never overwrites existing fields
 * with empty strings on partial imports, while still initializing missing optional
 * fields on insert.
 */
export const buildContactUpsertUpdate = (
  row: Record<string, unknown>,
  email: string,
): {
  $set: Record<string, string>;
  $setOnInsert?: Record<string, string>;
} => {
  const setFields: Record<string, string> = { email };
  const setOnInsertFields: Record<string, string> = {};

  for (const field of Object.keys(
    OPTIONAL_CONTACT_FIELD_VARIANTS,
  ) as OptionalContactField[]) {
    const rawValue = getRowValue(row, OPTIONAL_CONTACT_FIELD_VARIANTS[field]);
    const trimmed =
      rawValue !== undefined && rawValue !== null
        ? String(rawValue).trim()
        : "";
    if (trimmed.length > 0) {
      setFields[field] = trimmed;
    } else {
      setOnInsertFields[field] = "";
    }
  }

  return Object.keys(setOnInsertFields).length > 0
    ? { $set: setFields, $setOnInsert: setOnInsertFields }
    : { $set: setFields };
};

/**
 * Get all contacts with pagination, search, mailing status enrichment, and status filtering
 */
export const getContacts = async (req: Request, res: Response) => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10) || 1);
    const rawLimit = parseInt(String(req.query.limit ?? "20"), 10) || 20;
    const limit = Math.min(100, Math.max(1, rawLimit));
    const search =
      typeof req.query.search === "string" ? req.query.search.trim() : "";
    const statusFilter = normalizeContactStatusFilter(req.query.status);

    const query: Record<string, unknown> = {};
    if (search) {
      const escaped = escapeRegex(search);
      query.$or = [
        { email: { $regex: escaped, $options: "i" } },
        { lastName: { $regex: escaped, $options: "i" } },
        { firstName: { $regex: escaped, $options: "i" } },
      ];
    }

    const domain = "amcoeur.org";
    const mailingList = process.env.OVH_MAILING_LIST || "amcoeur";

    let ovhSubscribers: string[] = [];
    let ovhStatusAvailable = true;

    const [contacts, unsubscribes] = await Promise.all([
      Contact.find(query).sort({ createdAt: -1 }),
      Unsubscribe.find().select("email"),
    ]);

    try {
      ovhSubscribers = await getMailingListSubscribers(domain, mailingList);
    } catch (ovhErr) {
      ovhStatusAvailable = false;
      res.locals.logger?.warn?.(
        "Unable to fetch OVH subscribers for contact mailing status enrichment",
        ovhErr,
      );
    }

    const ovhSet = new Set(ovhSubscribers.map(normalizeEmail));
    const unsubscribedSet = new Set(
      unsubscribes.map((u) => normalizeEmail(u.email)),
    );

    const counts: ContactMailingStatusCounts = {
      all: 0,
      subscribed_ovh: 0,
      pending_sync: 0,
      unsubscribed: 0,
    };

    const enriched: EnrichedContact[] = contacts.map((doc) => {
      const plain =
        typeof (doc as { toObject?: () => ContactType }).toObject === "function"
          ? (doc as { toObject: () => ContactType }).toObject()
          : (doc as unknown as ContactType);
      const mailingStatus = computeContactMailingStatus(
        plain.email,
        ovhSet,
        unsubscribedSet,
      );
      counts.all++;
      counts[mailingStatus]++;
      return {
        ...plain,
        mailingStatus,
      };
    });

    const filtered =
      statusFilter === "all"
        ? enriched
        : enriched.filter((contact) => contact.mailingStatus === statusFilter);

    const total = filtered.length;
    const pages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, pages);
    const start = (safePage - 1) * limit;
    const pageItems = filtered.slice(start, start + limit);

    const responseBody: PaginatedContactsResponse = {
      data: pageItems,
      counts,
      ovhStatusAvailable,
      pagination: {
        total,
        page: safePage,
        limit,
        pages,
      },
    };

    return res.status(200).json(responseBody);
  } catch (err) {
    res.locals.logger.error(err);
    return res.status(500).send("Erreur lors de la récupération des contacts");
  }
};

/**
 * Create a new contact
 */
export const createContact = async (req: Request, res: Response) => {
  try {
    const { email, firstName, lastName, phone, zipCode, city, address } = req.body;

    if (!email) {
      return res.status(400).send("L'email est obligatoire");
    }

    if (!isValidEmail(email.toLowerCase().trim())) {
      return res.status(400).send("Le format de l'email est invalide (ex: exemple@domaine.com)");
    }

    const existing = await Contact.findOne({ email: email.toLowerCase().trim() });
    if (existing) {
      return res.status(400).send("Un contact avec cet email existe déjà");
    }

    const contact = new Contact({
      email: email.toLowerCase().trim(),
      firstName,
      lastName,
      phone,
      zipCode,
      city,
      address,
    });

    await contact.save();
    return res.status(201).json(contact);
  } catch (err) {
    res.locals.logger.error(err);
    return res.status(500).send("Erreur lors de la création du contact");
  }
};

/**
 * Update an existing local contact (with Zod validation and normalized email uniqueness check)
 */
export const updateContact = async (req: Request, res: Response) => {
  try {
    const rawId = Array.isArray(req.params.id) ? req.params.id[0] : req.params.id;
    const id = typeof rawId === "string" ? rawId.trim() : "";
    if (!id) {
      return res.status(400).send("Identifiant de contact manquant");
    }

    const parsed = updateContactSchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({
        message: parsed.error.issues[0]?.message || "Données de contact invalides",
      });
    }

    const existingContact = await Contact.findById(id);
    if (!existingContact) {
      return res.status(404).send("Contact introuvable");
    }

    const updatePayload: Record<string, string> = {};
    const { email, firstName, lastName, phone, zipCode, city, address } = parsed.data;

    if (email !== undefined) {
      const normalizedEmail = normalizeEmail(email);
      if (!isValidEmail(normalizedEmail)) {
        return res
          .status(400)
          .send("Le format de l'email est invalide (ex: exemple@domaine.com)");
      }
      const duplicate = await Contact.findOne({
        email: normalizedEmail,
        _id: { $ne: id },
      });
      if (duplicate) {
        return res.status(409).send("Un contact avec cet email existe déjà");
      }
      updatePayload.email = normalizedEmail;
    }

    if (firstName !== undefined) updatePayload.firstName = firstName;
    if (lastName !== undefined) updatePayload.lastName = lastName;
    if (phone !== undefined) updatePayload.phone = phone;
    if (zipCode !== undefined) updatePayload.zipCode = zipCode;
    if (city !== undefined) updatePayload.city = city;
    if (address !== undefined) updatePayload.address = address;

    const updated = await Contact.findByIdAndUpdate(
      id,
      { $set: updatePayload },
      { new: true },
    );

    return res.status(200).json(updated);
  } catch (err) {
    res.locals.logger.error(err);
    return res.status(500).send("Erreur lors de la mise à jour du contact");
  }
};

/**
 * Delete a contact
 */
export const deleteContact = async (req: Request, res: Response) => {
  try {
    const { id } = req.params;
    await Contact.findByIdAndDelete(id);
    return res.status(200).send("Contact supprimé");
  } catch (err) {
    res.locals.logger.error(err);
    return res.status(500).send("Erreur lors de la suppression du contact");
  }
};

/**
 * Export all contacts as CSV
 */
export const exportContacts = async (_req: Request, res: Response) => {
  try {
    const contacts = await Contact.find().sort({ lastName: 1, firstName: 1 });
    
    const csvData = contacts.map(c => ({
      nom: c.lastName || "",
      prenom: c.firstName || "",
      email: c.email,
      telephone: c.phone || "",
      code_postal: c.zipCode || "",
      ville: c.city || "",
      adresse: c.address || ""
    }));

    const csv = Papa.unparse(csvData, { delimiter: ";" });

    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", "attachment; filename=contacts_locaux.csv");
    return res.status(200).send(csv);
  } catch (err) {
    res.locals.logger.error(err);
    return res.status(500).send("Erreur lors de l'exportation des contacts");
  }
};

/**
 * Import contacts from CSV or Excel file
 */
export const importContacts = async (req: Request, res: Response) => {
  if (!req.file) {
    return res.status(400).send("Aucun fichier n'a été téléchargé");
  }

  const filePath = req.file.path;

  try {
    let data: Record<string, unknown>[] = [];

    if (req.file.originalname.toLowerCase().endsWith(".csv")) {
      try {
        const fileContent = fs.readFileSync(filePath, "utf8");
        data = parseContactsCsv(fileContent);
      } catch (err) {
        res.locals.logger.error("Erreur lors de la lecture du fichier CSV:", err);
        return res.status(400).send("Le fichier CSV est mal formé ou illisible");
      }
    } else {
      try {
        const workbook = XLSX.readFile(filePath);
        const sheetName = workbook.SheetNames[0];
        if (sheetName) {
          const worksheet = workbook.Sheets[sheetName];
          if (worksheet) {
            data = XLSX.utils.sheet_to_json<Record<string, unknown>>(worksheet);
          }
        }
      } catch (err: unknown) {
        const error = err as Error;
        res.locals.logger.error("Erreur lors de la lecture du fichier Excel:", error);
        return res.status(400).send(`Le fichier Excel est mal formé ou illisible: ${error.message || error}`);
      }
    }

    const unsubscribes = await Unsubscribe.find().select("email");
    const unsubscribedSet = new Set(
      unsubscribes.map((u) => normalizeEmail(u.email)),
    );
    const blacklistedEmailsSet = new Set<string>();

    const summary: ContactImportSummary = {
      imported: 0,
      updated: 0,
      errors: 0,
      blacklistedCount: 0,
      blacklistedEmails: [],
      details: [],
    };
    let rowNumber = 1; // Row 1 is the header row

    for (const row of data) {
      rowNumber++;
      let normalizedEmail = "";
      try {
        const rawEmail = getRowValue(row, ["email", "e-mail", "courriel"]);

        if (rawEmail === undefined || rawEmail === null || String(rawEmail).trim() === "") {
          summary.errors++;
          summary.details.push({ row: rowNumber, error: "Email manquant ou colonne 'email' non trouvée" });
          continue;
        }

        // Force string conversion to avoid .toLowerCase() errors on numeric cells
        normalizedEmail = String(rawEmail).toLowerCase().trim();

        if (!normalizedEmail || !isValidEmail(normalizedEmail)) {
          summary.errors++;
          summary.details.push({
            row: rowNumber,
            email: normalizedEmail,
            error: "Format d'email invalide (ex: exemple@domaine.com)",
          });
          continue;
        }

        const updateDoc = buildContactUpsertUpdate(row, normalizedEmail);

        const result = await Contact.findOneAndUpdate(
          { email: normalizedEmail },
          updateDoc,
          { upsert: true, new: true, includeResultMetadata: true },
        );

        if (result.lastErrorObject?.updatedExisting) {
          summary.updated++;
        } else {
          summary.imported++;
        }

        if (unsubscribedSet.has(normalizedEmail)) {
          blacklistedEmailsSet.add(normalizedEmail);
        }
      } catch (err: unknown) {
        const error = err as Error;
        res.locals.logger.error(`Erreur lors du traitement d'une ligne d'import:`, { row, error });
        summary.errors++;
        summary.details.push({
          row: rowNumber,
          email: normalizedEmail || String(row.email || ""),
          error: error.message || "Erreur inconnue lors de l'enregistrement",
        });
      }
    }

    const sortedBlacklisted = Array.from(blacklistedEmailsSet).sort((a, b) =>
      a.localeCompare(b),
    );
    summary.blacklistedCount = sortedBlacklisted.length;
    summary.blacklistedEmails = sortedBlacklisted.slice(0, 50);

    // On ne renvoie que les 50 premières erreurs pour ne pas saturer la réponse
    if (summary.details.length > 50) {
      summary.details = summary.details.slice(0, 50);
      summary.details.push({ error: "... et d'autres erreurs non affichées" });
    }


    return res.status(200).json({
      message: "Importation terminée",
      summary,
    });
  } catch (err) {
    res.locals.logger.error("Erreur générale lors de l'importation:", err);
    return res.status(500).send("Erreur lors de l'importation des contacts");
  } finally {
    // Toujours supprimer le fichier temporaire
    if (fs.existsSync(filePath)) {
      try {
        fs.unlinkSync(filePath);
      } catch (unlinkErr) {
        res.locals.logger.error("Impossible de supprimer le fichier temporaire:", unlinkErr);
      }
    }
  }
};
