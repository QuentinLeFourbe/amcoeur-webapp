import type {
  AddOvhSubscriberConflictResponse,
  AddOvhSubscriberResponse,
  AddUnsubscribeResponse,
  BulkRemoveOvhSubscribersResponse,
  CampaignBlockSnapshot,
  CampaignHistoryItem,
  EmailBlock,
  EmailCampaignDto,
  EmailImageBlock,
  MailingListStatsResponse,
  OvhHealthAudit,
  OvhSubscriberFilter,
  OvhSubscriberItem,
  OvhSubscribersCounts,
  OvhSubscriberStatus,
  PaginatedCampaignsResponse,
  PaginatedOvhSubscribersResponse,
  PaginatedUnsubscribesResponse,
  PurgeUnsubscribedResponse,
  RemoveUnsubscribeResponse,
  RepatriateOvhSubscribersResponse,
  SendCampaignResponse,
  SyncDryRunResponse,
  SyncPreviewBuckets,
  SyncSummary,
  UnsubscribeItem,
  UnsubscribesCounts,
  UserServerData,
} from "@amcoeur/types";
import {
  addOvhSubscriberSchema,
  addUnsubscribeSchema,
  bulkRemoveOvhSubscribersSchema,
  EmailBlockType,
  emailCampaignSchema,
  isDeliverableEmail,
  repatriateOvhSubscribersSchema,
  syncOptionsSchema,
} from "@amcoeur/types";
import type { Request, Response } from "express";
import fs from "fs";
import Papa from "papaparse";
import path from "path";
import { v4 as uuidv4 } from "uuid";

import Campaign from "../models/campaign.js";
import Contact from "../models/contact.js";
import Unsubscribe from "../models/unsubscribe.js";
import { generateEmailHtml, generateEmailText } from "../services/emailGeneratorService.js";
import {
  DEFAULT_EMAIL_IMAGE_TARGET_WIDTH,
  processEmailImage,
} from "../services/imageProcessingService.js";
import {
  acquireSyncLock,
  createSyncJob,
  getActiveSyncJobId,
  getSyncJob,
  releaseSyncLock,
  type SyncFailedItem,
  updateSyncJob,
} from "../services/jobService.js";
import {
  addSubscriberToMailingList,
  getMailingListSubscribers,
  getMailingListSubscribersWithMeta,
  invalidateMailingListCache,
  removeFromMailingList,
} from "../services/mailingListService.js";
import { type MailAttachment, sendEmail } from "../services/mailService.js";
import {
  buildEmailAssetBaseUrl,
  deleteStoredImage,
  ensurePublicAssetUploaded,
  getPublicImageBaseUrl,
  isS3StorageEnabled,
} from "../services/storageService.js";
import { logger } from "../utils/logger.js";

const normalizeEmail = (email: string): string => email.toLowerCase().trim();

const isValidEmail = (email: string): boolean => isDeliverableEmail(email);

const extractErrorMessage = (error: unknown): string => {
  if (error instanceof Error && error.message) {
    return error.message;
  }
  if (typeof error === "string" && error.length > 0) {
    return error;
  }
  return "Erreur inconnue";
};

/**
 * Computes the cross-referenced health audit across OVH subscribers, local Contacts, and Unsubscribes.
 */
export const computeOvhHealthAudit = (params: {
  ovhSubscribers: string[];
  contactEmails: string[];
  unsubscribedEmails: string[];
  fetchedAt: string;
}): OvhHealthAudit => {
  const { ovhSubscribers, contactEmails, unsubscribedEmails, fetchedAt } = params;

  const unsubscribedSet = new Set(unsubscribedEmails.map(normalizeEmail));
  const contactSet = new Set(contactEmails.map(normalizeEmail));

  const seenOvh = new Set<string>();
  const unsubscribedInOvh: string[] = [];
  let ovhOnlyCount = 0;

  for (const rawEmail of ovhSubscribers) {
    const normalized = normalizeEmail(rawEmail);
    if (seenOvh.has(normalized)) {
      continue;
    }
    seenOvh.add(normalized);

    if (unsubscribedSet.has(normalized)) {
      unsubscribedInOvh.push(normalized);
    } else if (!contactSet.has(normalized)) {
      ovhOnlyCount++;
    }
  }

  unsubscribedInOvh.sort((a, b) => a.localeCompare(b));

  const seenEligibleContacts = new Set<string>();
  let syncedCount = 0;
  let pendingToOvhCount = 0;

  for (const rawEmail of contactEmails) {
    const normalized = normalizeEmail(rawEmail);
    if (
      seenEligibleContacts.has(normalized) ||
      unsubscribedSet.has(normalized) ||
      !isValidEmail(normalized)
    ) {
      continue;
    }
    seenEligibleContacts.add(normalized);

    if (seenOvh.has(normalized)) {
      syncedCount++;
    } else {
      pendingToOvhCount++;
    }
  }

  return {
    ovhCount: ovhSubscribers.length,
    contactsCount: contactEmails.length,
    unsubscribesCount: unsubscribedEmails.length,
    unsubscribedInOvh,
    ovhOnlyCount,
    pendingToOvhCount,
    syncedCount,
    fetchedAt,
  };
};

const buildMailingListStatsPayload = async (
  forceRefresh: boolean,
): Promise<MailingListStatsResponse> => {
  const domain = "amcoeur.org";
  const mailingList = process.env.OVH_MAILING_LIST || "amcoeur";

  const [ovhResult, unsubscribes, contacts] = await Promise.all([
    getMailingListSubscribersWithMeta(domain, mailingList, { forceRefresh }),
    Unsubscribe.find().select("email"),
    Contact.find().select("email"),
  ]);

  const audit = computeOvhHealthAudit({
    ovhSubscribers: ovhResult.subscribers,
    contactEmails: contacts.map((c) => c.email),
    unsubscribedEmails: unsubscribes.map((u) => u.email),
    fetchedAt: ovhResult.fetchedAt,
  });

  return {
    ovh: {
      count: ovhResult.subscribers.length,
      name: mailingList,
      emails: ovhResult.subscribers,
      fetchedAt: ovhResult.fetchedAt,
    },
    db: {
      contactsCount: contacts.length,
      unsubscribesCount: unsubscribes.length,
    },
    audit,
  };
};


const UNSUBSCRIBE_BASE_URL = "https://amcoeur.org/unsubscribe";

/**
 * Builds the campaign footer unsubscription URL.
 * Production broadcasts link cleanly to `/unsubscribe` without a hardcoded email;
 * targeted test sends pre-fill the recipient address via `?email=`.
 */
export const buildCampaignUnsubscriptionUrl = (
  targetEmail?: string,
): string => {
  const normalizedTarget = targetEmail?.trim();
  if (normalizedTarget) {
    return `${UNSUBSCRIBE_BASE_URL}?email=${encodeURIComponent(normalizedTarget)}`;
  }
  return UNSUBSCRIBE_BASE_URL;
};

/**
 * Removes any remaining temporary files uploaded by Multer so failed or
 * rejected campaign requests never leak files on disk.
 */
/**
 * Converts email blocks into serializable snapshots stored in MongoDB campaign history.
 * Strips transient browser `File` properties and `blob:` URLs while keeping persistent URLs.
 */
export const toCampaignBlockSnapshots = (
  blocks: EmailBlock[],
): CampaignBlockSnapshot[] =>
  blocks.map((block) => {
    if (block.type === EmailBlockType.IMAGE) {
      return {
        type: EmailBlockType.IMAGE,
        images: block.images.map((img) => ({
          ...(img.url && !img.url.startsWith("blob:") ? { url: img.url } : {}),
          ...(img.aspectRatio ? { aspectRatio: img.aspectRatio } : {}),
          ...(img.displaySize ? { displaySize: img.displaySize } : {}),
          ...(typeof img.maxHeight === "number"
            ? { maxHeight: img.maxHeight }
            : {}),
          ...(img.caption !== undefined ? { caption: img.caption } : {}),
        })),
      };
    }
    if (block.type === EmailBlockType.BUTTON) {
      return {
        type: EmailBlockType.BUTTON,
        label: block.label,
        url: block.url,
        ...(block.variant ? { variant: block.variant } : {}),
        ...(block.align ? { align: block.align } : {}),
      };
    }
    if (block.type === EmailBlockType.TEXT) {
      return { type: EmailBlockType.TEXT, content: block.content };
    }
    return { type: EmailBlockType.TITLE, content: block.content };
  });

/**
 * Binds uploaded files to their image slots (`"<blockIndex>.<imageIndex>"`).
 * The client sends `fileSlots` as a JSON array listing one slot per uploaded file,
 * in the same order as the files. Returns `null` when the mapping is missing,
 * malformed, inconsistent with the number of files, or contains duplicate slots.
 */
export const resolveCampaignFileSlots = (
  rawSlots: unknown,
  files: Express.Multer.File[],
): Map<string, Express.Multer.File> | null => {
  const fileBySlot = new Map<string, Express.Multer.File>();
  if (files.length === 0) {
    return fileBySlot;
  }
  if (typeof rawSlots !== "string") {
    return null;
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawSlots);
  } catch {
    return null;
  }

  if (
    !Array.isArray(parsed) ||
    parsed.length !== files.length ||
    !parsed.every(
      (slot): slot is string =>
        typeof slot === "string" && /^\d+\.\d+$/.test(slot),
    )
  ) {
    return null;
  }

  for (const [index, slot] of parsed.entries()) {
    const file = files[index];
    if (!file || fileBySlot.has(slot)) {
      return null;
    }
    fileBySlot.set(slot, file);
  }
  return fileBySlot;
};

const resolveSentBy = (res: Response): string | undefined => {
  const user = res.locals?.user as UserServerData | undefined;
  const candidate = user?.email?.trim();
  return candidate || undefined;
};

/**
 * Handles the submission of an email campaign.
 * This controller performs several steps:
 * 1. Parses and validates the campaign JSON payload with Zod.
 * 2. Processes and resizes uploaded images to generate absolute public URLs.
 * 3. Uses the shared email-builder library to generate both HTML and Plain Text versions.
 * 4. Sends the final multi-part email via the mail provider with List-Unsubscribe and Reply-To headers.
 * 5. Cleans up newly uploaded campaign images if processing/sending fails before completion.
 * 6. Persists a Campaign history record for both successful and failed send attempts.
 *
 * @param req - Express request with campaign body and image files
 * @param res - Express response
 */
export const sendCampaign = async (req: Request, res: Response) => {
  const files = Array.isArray(req.files)
    ? (req.files as Express.Multer.File[])
    : [];

  let validatedCampaign: EmailCampaignDto | null = null;
  let resolvedTarget: string | null = null;
  let isTest = false;
  let snapshotBlocks: CampaignBlockSnapshot[] = [];
  let recipientCountSnapshot: number | undefined;
  const uploadedImageKeys: string[] = [];
  const sentBy = resolveSentBy(res);

  try {
    if (typeof req.body?.campaign !== "string" || !req.body.campaign.trim()) {
      return res.status(400).json({ message: "Données de campagne manquantes" });
    }

    let rawCampaign: unknown;
    try {
      rawCampaign = JSON.parse(req.body.campaign);
    } catch {
      return res
        .status(400)
        .json({ message: "Format JSON de campagne invalide" });
    }

    const parsed = emailCampaignSchema.safeParse(rawCampaign);
    if (!parsed.success) {
      return res.status(400).json({
        message:
          parsed.error.issues[0]?.message || "Données de campagne invalides",
        issues: parsed.error.issues,
      });
    }

    const campaignData: EmailCampaignDto = parsed.data;
    validatedCampaign = campaignData;
    snapshotBlocks = toCampaignBlockSnapshots(campaignData.blocks);

    const explicitTargetEmail = campaignData.targetEmail?.trim() || undefined;
    isTest = Boolean(explicitTargetEmail);

    // 1. Resolve recipient before processing images so missing config fails fast
    const target = explicitTargetEmail || process.env.NEWSLETTER_TARGET_EMAIL;
    if (!target) {
      return res
        .status(400)
        .send("Destinataire manquant (NEWSLETTER_TARGET_EMAIL non défini)");
    }
    resolvedTarget = target;

    // Validate uploaded file slots before querying OVH or processing images
    const fileBySlot = resolveCampaignFileSlots(req.body?.fileSlots, files);
    if (!fileBySlot) {
      return res
        .status(400)
        .json({ message: "Association fichiers/images invalide" });
    }
    for (const slot of fileBySlot.keys()) {
      const [rawBlockIndex, rawImageIndex] = slot.split(".");
      const block = campaignData.blocks[Number(rawBlockIndex)];
      const imageIndex = Number(rawImageIndex);
      if (
        !block ||
        block.type !== EmailBlockType.IMAGE ||
        imageIndex < 0 ||
        imageIndex >= block.images.length
      ) {
        return res
          .status(400)
          .json({ message: "Association fichiers/images invalide" });
      }
    }

    // Best-effort recipient count snapshot for history auditing
    if (isTest) {
      recipientCountSnapshot = 1;
    } else {
      try {
        const domain = "amcoeur.org";
        const mailingList = process.env.OVH_MAILING_LIST || "amcoeur";
        const subscribers = await getMailingListSubscribers(
          domain,
          mailingList,
        );
        recipientCountSnapshot = subscribers.length;
      } catch (ovhErr) {
        logger.warn(
          "Unable to snapshot OVH subscriber count before sending campaign:",
          ovhErr,
        );
      }
    }

    const baseUrl = buildEmailAssetBaseUrl();
    const attachments: MailAttachment[] = [];
    const logoPath = path.join(
      process.cwd(),
      "apps/server/assets/amcoeur_logo.jpg",
    );

    if (getPublicImageBaseUrl() && isS3StorageEnabled()) {
      try {
        await ensurePublicAssetUploaded("assets/amcoeur_logo.jpg", logoPath);
      } catch (assetErr) {
        logger.warn(
          "Unable to ensure amcoeur_logo.jpg is uploaded to public S3 CDN:",
          assetErr,
        );
      }
    }

    // Only embed the logo as a CID attachment when EmailLayout does not use an HTTP logo URL
    if (!baseUrl.startsWith("http") && fs.existsSync(logoPath)) {
      attachments.push({
        filename: "amcoeur_logo.jpg",
        path: logoPath,
        cid: "logo_amcoeur",
      });
    }

    // 2. Process images to generate absolute URLs; each uploaded file is bound to its explicit slot
    const processedBlocks: EmailBlock[] = [];

    for (const [blockIndex, block] of campaignData.blocks.entries()) {
      if (block.type === EmailBlockType.IMAGE) {
        const imagesCount = block.images.length;
        const targetWidth = Math.floor(
          DEFAULT_EMAIL_IMAGE_TARGET_WIDTH / imagesCount,
        );
        const processedImages: EmailImageBlock["images"] = [];

        for (const [imageIndex, img] of block.images.entries()) {
          // If a new file was uploaded for this exact image slot
          const currentFile = fileBySlot.get(`${blockIndex}.${imageIndex}`);
          if (currentFile) {
            const processed = await processEmailImage(currentFile, targetWidth);
            uploadedImageKeys.push(processed.key);
            processedImages.push({ ...img, url: processed.url });
          } else {
            // Keep existing URL (if it's already an absolute URL)
            processedImages.push(img);
          }
        }
        processedBlocks.push({ ...block, images: processedImages });
      } else {
        processedBlocks.push(block);
      }
    }

    // 3. Generate the HTML and Text versions using the shared email-builder library
    const unsubscriptionUrl = buildCampaignUnsubscriptionUrl(explicitTargetEmail);
    const contactEmail = process.env.CONTACT_EMAIL || "contact@amcoeur.org";
    const normalizedPreheader = campaignData.preheader?.trim() || undefined;

    const [html, text] = await Promise.all([
      normalizedPreheader
        ? generateEmailHtml(
            processedBlocks,
            campaignData.subject,
            baseUrl,
            unsubscriptionUrl,
            contactEmail,
            normalizedPreheader,
          )
        : generateEmailHtml(
            processedBlocks,
            campaignData.subject,
            baseUrl,
            unsubscriptionUrl,
            contactEmail,
          ),
      normalizedPreheader
        ? generateEmailText(
            processedBlocks,
            campaignData.subject,
            unsubscriptionUrl,
            contactEmail,
            normalizedPreheader,
          )
        : generateEmailText(
            processedBlocks,
            campaignData.subject,
            unsubscriptionUrl,
            contactEmail,
          ),
    ]);

    // 4. Send the campaign via the dedicated newsletter SMTP account
    await sendEmail({
      senderAccount: "newsletter",
      to: target,
      replyTo: contactEmail,
      subject: campaignData.subject,
      html,
      text,
      headers: {
        "List-Unsubscribe": `<${UNSUBSCRIBE_BASE_URL}>`,
      },
      ...(attachments.length > 0 ? { attachments } : {}),
    });

    // Update history snapshot only after sending succeeds so failed records never reference cleaned-up images
    snapshotBlocks = toCampaignBlockSnapshots(processedBlocks);

    let campaignId: string | undefined;
    try {
      const saved = await Campaign.create({
        subject: campaignData.subject,
        ...(normalizedPreheader ? { preheader: normalizedPreheader } : {}),
        blocks: snapshotBlocks,
        target,
        isTest,
        status: "sent",
        recipientCountSnapshot,
        sentBy,
        sentAt: new Date(),
      });
      if (saved?._id) {
        campaignId = String(saved._id);
      }
    } catch (historyErr) {
      logger.error(
        "Campaign email sent but failed to persist campaign history record:",
        historyErr,
      );
    }

    const responseBody: SendCampaignResponse = {
      message: "Campagne envoyée avec succès",
      target,
      isTest,
      ...(campaignId ? { campaignId } : {}),
    };
    return res.status(200).json(responseBody);
  } catch (err) {
    const errorMessage = extractErrorMessage(err);
    logger.error("Error in sendCampaign:", err);

    // Remove newly uploaded images so a failed send leaves no orphan files in storage
    if (uploadedImageKeys.length > 0) {
      const cleanupResults = await Promise.allSettled(
        uploadedImageKeys.map((key) => deleteStoredImage(key)),
      );
      cleanupResults.forEach((result, index) => {
        if (result.status === "rejected") {
          logger.error(
            `Failed to clean up orphan campaign image ${uploadedImageKeys[index]}:`,
            result.reason,
          );
        }
      });
    }

    if (validatedCampaign && resolvedTarget) {
      const failedPreheader = validatedCampaign.preheader?.trim();
      try {
        await Campaign.create({
          subject: validatedCampaign.subject,
          ...(failedPreheader ? { preheader: failedPreheader } : {}),
          blocks: snapshotBlocks,
          target: resolvedTarget,
          isTest,
          status: "failed",
          errorMessage,
          recipientCountSnapshot,
          sentBy,
          sentAt: new Date(),
        });
      } catch (historyErr) {
        logger.error(
          "Failed to persist failed campaign history record:",
          historyErr,
        );
      }
    }

    return res.status(500).json({
      message: `Erreur lors de l'envoi de la campagne : ${errorMessage}`,
    });
  }
};

/**
 * Returns paginated sent/failed email campaigns history, newest first.
 */
export const getCampaigns = async (req: Request, res: Response) => {
  try {
    const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10) || 1);
    const rawLimit = parseInt(String(req.query.limit ?? "10"), 10) || 10;
    const limit = Math.min(50, Math.max(1, rawLimit));

    const total = await Campaign.countDocuments();
    const pages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, pages);
    const skip = (safePage - 1) * limit;

    const docs = await Campaign.find()
      .sort({ sentAt: -1 })
      .skip(skip)
      .limit(limit);

    const data: CampaignHistoryItem[] = docs.map((doc) => ({
      _id: String(doc._id),
      subject: doc.subject,
      ...(doc.preheader ? { preheader: doc.preheader } : {}),
      blocks: Array.isArray(doc.blocks) ? doc.blocks : [],
      target: doc.target,
      isTest: Boolean(doc.isTest),
      status: doc.status,
      ...(doc.errorMessage ? { errorMessage: doc.errorMessage } : {}),
      ...(typeof doc.recipientCountSnapshot === "number"
        ? { recipientCountSnapshot: doc.recipientCountSnapshot }
        : {}),
      ...(doc.sentBy ? { sentBy: doc.sentBy } : {}),
      sentAt:
        doc.sentAt instanceof Date
          ? doc.sentAt.toISOString()
          : new Date(doc.sentAt).toISOString(),
    }));

    const responseBody: PaginatedCampaignsResponse = {
      data,
      pagination: {
        total,
        page: safePage,
        limit,
        pages,
      },
    };

    return res.status(200).json(responseBody);
  } catch (err) {
    logger.error("Error in getCampaigns:", err);
    return res
      .status(500)
      .json({ message: "Erreur lors de la récupération de l'historique des campagnes" });
  }
};

/**
 * Force refresh the mailing list cache and return new stats with health audit
 */
export const refreshMailingList = async (_req: Request, res: Response) => {
  try {
    const payload = await buildMailingListStatsPayload(true);
    return res.status(200).json(payload);
  } catch (err) {
    logger.error("Error in refreshMailingList:", err);
    return res.status(500).send("Erreur lors du rafraîchissement de la liste");
  }
};

const STATUS_SORT_ORDER: Record<OvhSubscriberStatus, number> = {
  unsubscribed_on_ovh: 0,
  ovh_only: 1,
  synced: 2,
};

/**
 * Normalizes query filter aliases (e.g. `unsubscribed` -> `unsubscribed_on_ovh`).
 */
export const normalizeOvhSubscriberFilter = (
  rawFilter: unknown,
): OvhSubscriberFilter => {
  if (typeof rawFilter !== "string") {
    return "all";
  }
  const value = rawFilter.trim().toLowerCase();
  if (value === "unsubscribed" || value === "unsubscribed_on_ovh") {
    return "unsubscribed_on_ovh";
  }
  if (value === "ovh_only" || value === "synced") {
    return value;
  }
  return "all";
};

/**
 * Builds deduplicated OVH subscribers enriched with local contact identity and cross-status.
 * Anomalies (`unsubscribed_on_ovh`, then `ovh_only`) are sorted before `synced`.
 */
export const buildEnrichedOvhSubscribers = (params: {
  ovhSubscribers: string[];
  contacts: Array<{
    _id?: { toString(): string } | string;
    email: string;
    firstName?: string;
    lastName?: string;
  }>;
  unsubscribedEmails: string[];
}): { items: OvhSubscriberItem[]; counts: OvhSubscribersCounts } => {
  const unsubscribedSet = new Set(params.unsubscribedEmails.map(normalizeEmail));
  const contactByEmail = new Map<
    string,
    { contactId?: string; firstName?: string; lastName?: string }
  >();

  for (const contact of params.contacts) {
    const normalized = normalizeEmail(contact.email);
    if (!contactByEmail.has(normalized)) {
      contactByEmail.set(normalized, {
        contactId: contact._id ? String(contact._id) : undefined,
        firstName: contact.firstName,
        lastName: contact.lastName,
      });
    }
  }

  const seenOvh = new Set<string>();
  const items: OvhSubscriberItem[] = [];
  const counts: OvhSubscribersCounts = {
    all: 0,
    synced: 0,
    unsubscribed_on_ovh: 0,
    ovh_only: 0,
  };

  for (const rawEmail of params.ovhSubscribers) {
    const normalized = normalizeEmail(rawEmail);
    if (!normalized || seenOvh.has(normalized)) {
      continue;
    }
    seenOvh.add(normalized);

    const linkedContact = contactByEmail.get(normalized);
    let status: OvhSubscriberStatus;
    if (unsubscribedSet.has(normalized)) {
      status = "unsubscribed_on_ovh";
    } else if (linkedContact) {
      status = "synced";
    } else {
      status = "ovh_only";
    }

    counts.all++;
    counts[status]++;

    items.push({
      email: normalized,
      status,
      ...(linkedContact?.contactId ? { contactId: linkedContact.contactId } : {}),
      ...(linkedContact?.firstName ? { firstName: linkedContact.firstName } : {}),
      ...(linkedContact?.lastName ? { lastName: linkedContact.lastName } : {}),
    });
  }

  items.sort((a, b) => {
    const rankDiff = STATUS_SORT_ORDER[a.status] - STATUS_SORT_ORDER[b.status];
    if (rankDiff !== 0) {
      return rankDiff;
    }
    return a.email.localeCompare(b.email);
  });

  return { items, counts };
};

const filterEnrichedSubscribers = (
  items: OvhSubscriberItem[],
  filter: OvhSubscriberFilter,
  search: string,
): OvhSubscriberItem[] => {
  const normalizedSearch = search.trim().toLowerCase();
  return items.filter((item) => {
    if (filter !== "all" && item.status !== filter) {
      return false;
    }
    if (!normalizedSearch) {
      return true;
    }
    return (
      item.email.includes(normalizedSearch) ||
      (item.firstName?.toLowerCase().includes(normalizedSearch) ?? false) ||
      (item.lastName?.toLowerCase().includes(normalizedSearch) ?? false)
    );
  });
};

const parseAddToUnsubscribesFlag = (req: Request): boolean => {
  const queryVal = req.query?.addToUnsubscribes;
  if (typeof queryVal === "string") {
    return queryVal.toLowerCase() !== "false";
  }
  const body = req.body as { addToUnsubscribes?: unknown } | undefined;
  if (typeof body?.addToUnsubscribes === "boolean") {
    return body.addToUnsubscribes;
  }
  return true;
};

/**
 * Remove a single subscriber from the OVH mailing list.
 * Supports `addToUnsubscribes` (default true) to distinguish OVH-only removal vs blacklisting.
 */
export const removeSubscriber = async (req: Request, res: Response) => {
  try {
    const rawEmail = Array.isArray(req.params.email)
      ? req.params.email[0]
      : req.params.email;
    const email = typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";
    if (!email) {
      return res.status(400).send("Email manquant");
    }

    const addToUnsubscribes = parseAddToUnsubscribesFlag(req);
    const domain = "amcoeur.org";
    const mailingList = process.env.OVH_MAILING_LIST || "amcoeur";

    await removeFromMailingList(domain, mailingList, email);

    if (addToUnsubscribes) {
      await Unsubscribe.findOneAndUpdate(
        { email },
        {
          $set: {
            unsubscribedAt: new Date(),
          },
        },
        { upsert: true },
      );
      return res.status(200).send("Abonné supprimé et enregistré comme désinscrit");
    }

    return res.status(200).send("Abonné retiré de la liste OVH");
  } catch (err) {
    logger.error("Error in removeSubscriber:", err);
    return res.status(500).send("Erreur lors de la suppression de l'abonné");
  }
};

/**
 * Paginated, searchable, filterable OVH subscribers listing enriched with cross-status and contact identity.
 */
export const getOvhSubscribers = async (req: Request, res: Response) => {
  try {
    const domain = "amcoeur.org";
    const mailingList = process.env.OVH_MAILING_LIST || "amcoeur";

    const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10) || 1);
    const rawLimit = parseInt(String(req.query.limit ?? "25"), 10) || 25;
    const limit = Math.min(100, Math.max(1, rawLimit));
    const search = typeof req.query.search === "string" ? req.query.search : "";
    const filter = normalizeOvhSubscriberFilter(req.query.filter);

    const [ovhResult, contacts, unsubscribes] = await Promise.all([
      getMailingListSubscribersWithMeta(domain, mailingList),
      Contact.find().select("email firstName lastName"),
      Unsubscribe.find().select("email"),
    ]);

    const { items, counts } = buildEnrichedOvhSubscribers({
      ovhSubscribers: ovhResult.subscribers,
      contacts,
      unsubscribedEmails: unsubscribes.map((u) => u.email),
    });

    const filtered = filterEnrichedSubscribers(items, filter, search);
    const total = filtered.length;
    const pages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, pages);
    const start = (safePage - 1) * limit;
    const pageItems = filtered.slice(start, start + limit);

    const responseBody: PaginatedOvhSubscribersResponse = {
      data: pageItems,
      counts,
      fetchedAt: ovhResult.fetchedAt,
      pagination: {
        total,
        page: safePage,
        limit,
        pages,
      },
    };

    return res.status(200).json(responseBody);
  } catch (err) {
    logger.error("Error in getOvhSubscribers:", err);
    return res.status(500).send("Erreur lors de la récupération des abonnés OVH");
  }
};

/**
 * Manually adds an email to the OVH mailing list with a strict Unsubscribes RGPD guard.
 */
export const addOvhSubscriber = async (req: Request, res: Response) => {
  try {
    const parsed = addOvhSubscriberSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ message: parsed.error.issues[0]?.message || "Email invalide" });
    }

    const email = normalizeEmail(parsed.data.email);
    const allowUnsubscribedOverride = parsed.data.allowUnsubscribedOverride;
    const domain = "amcoeur.org";
    const mailingList = process.env.OVH_MAILING_LIST || "amcoeur";

    const existingUnsubscribe = await Unsubscribe.findOne({ email });
    if (existingUnsubscribe && !allowUnsubscribedOverride) {
      const conflictBody: AddOvhSubscriberConflictResponse = {
        code: "EMAIL_UNSUBSCRIBED",
        message: "Cet email figure dans la liste noire des désinscrits.",
        unsubscribedAt: existingUnsubscribe.unsubscribedAt.toISOString(),
      };
      return res.status(409).json(conflictBody);
    }

    // Remove from blacklist first when admin explicitly confirmed re-subscription
    if (existingUnsubscribe && allowUnsubscribedOverride) {
      await Unsubscribe.deleteOne({ email });
    }

    const result = await addSubscriberToMailingList(domain, mailingList, email);

    const responseBody: AddOvhSubscriberResponse = {
      message: result.alreadyPresent
        ? "Cet abonné est déjà présent sur la liste OVH"
        : "Abonné ajouté à la liste OVH",
      email,
      alreadyPresent: result.alreadyPresent,
    };

    return res.status(result.alreadyPresent ? 200 : 201).json(responseBody);
  } catch (err) {
    logger.error("Error in addOvhSubscriber:", err);
    return res.status(500).send("Erreur lors de l'ajout de l'abonné sur OVH");
  }
};

/**
 * Bulk-removes selected subscribers from OVH, optionally adding them to Unsubscribes.
 */
export const bulkRemoveOvhSubscribers = async (req: Request, res: Response) => {
  try {
    const parsed = bulkRemoveOvhSubscribersSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ message: parsed.error.issues[0]?.message || "Requête invalide" });
    }

    const domain = "amcoeur.org";
    const mailingList = process.env.OVH_MAILING_LIST || "amcoeur";
    const addToUnsubscribes = parsed.data.addToUnsubscribes;
    const uniqueEmails = Array.from(
      new Set(parsed.data.emails.map(normalizeEmail).filter(Boolean)),
    );

    let removedCount = 0;
    let blacklistedCount = 0;
    const failed: { email: string; reason: string }[] = [];

    for (const email of uniqueEmails) {
      try {
        const result = await removeFromMailingList(domain, mailingList, email, {
          invalidateCache: false,
        });
        if (!result.notFound) {
          removedCount++;
        }

        if (addToUnsubscribes) {
          await Unsubscribe.findOneAndUpdate(
            { email },
            {
              $set: {
                unsubscribedAt: new Date(),
              },
            },
            { upsert: true },
          );
          blacklistedCount++;
        }
      } catch (error) {
        logger.error(`Bulk remove error for ${email}:`, error);
        failed.push({ email, reason: extractErrorMessage(error) });
      }
    }

    if (removedCount > 0) {
      await invalidateMailingListCache(domain, mailingList);
    }

    const responseBody: BulkRemoveOvhSubscribersResponse = {
      message: "Suppression en lot terminée",
      removedCount,
      blacklistedCount,
      failed,
    };

    return res.status(200).json(responseBody);
  } catch (err) {
    logger.error("Error in bulkRemoveOvhSubscribers:", err);
    return res.status(500).send("Erreur lors de la suppression en lot sur OVH");
  }
};

/**
 * Repatriates selected OVH-only emails into local Contacts while skipping blacklisted or existing contacts.
 */
export const repatriateOvhSubscribers = async (req: Request, res: Response) => {
  try {
    const parsed = repatriateOvhSubscribersSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ message: parsed.error.issues[0]?.message || "Requête invalide" });
    }

    const uniqueEmails = Array.from(
      new Set(parsed.data.emails.map(normalizeEmail).filter(Boolean)),
    );

    const [unsubscribes, existingContacts] = await Promise.all([
      Unsubscribe.find({ email: { $in: uniqueEmails } }).select("email"),
      Contact.find({ email: { $in: uniqueEmails } }).select("email"),
    ]);

    const unsubscribedSet = new Set(unsubscribes.map((u) => normalizeEmail(u.email)));
    const existingSet = new Set(existingContacts.map((c) => normalizeEmail(c.email)));

    let importedCount = 0;
    let skippedExistingCount = 0;
    let skippedUnsubscribedCount = 0;
    let invalidCount = 0;

    for (const email of uniqueEmails) {
      if (!isValidEmail(email)) {
        invalidCount++;
        continue;
      }
      if (unsubscribedSet.has(email)) {
        skippedUnsubscribedCount++;
        continue;
      }
      if (existingSet.has(email)) {
        skippedExistingCount++;
        continue;
      }

      await Contact.findOneAndUpdate(
        { email },
        { $setOnInsert: { email } },
        { upsert: true, new: true },
      );
      importedCount++;
    }

    const responseBody: RepatriateOvhSubscribersResponse = {
      message: "Rapatriement terminé",
      importedCount,
      skippedExistingCount,
      skippedUnsubscribedCount,
      invalidCount,
    };

    return res.status(200).json(responseBody);
  } catch (err) {
    logger.error("Error in repatriateOvhSubscribers:", err);
    return res.status(500).send("Erreur lors du rapatriement vers les contacts locaux");
  }
};

/**
 * Enriches Unsubscribe records with live OVH presence flags and prioritizes OVH anomalies first.
 */
export const buildEnrichedUnsubscribes = (params: {
  unsubscribes: Array<{
    email: string;
    unsubscribedAt: Date | string;
  }>;
  ovhSubscribers: string[];
}): { items: UnsubscribeItem[]; counts: UnsubscribesCounts } => {
  const ovhSet = new Set(params.ovhSubscribers.map(normalizeEmail));
  const items: UnsubscribeItem[] = [];
  let presentOnOvh = 0;

  for (const record of params.unsubscribes) {
    const email = normalizeEmail(record.email);
    if (!email) {
      continue;
    }
    const isPresentOnOvh = ovhSet.has(email);
    if (isPresentOnOvh) {
      presentOnOvh++;
    }
    const dateObj =
      record.unsubscribedAt instanceof Date
        ? record.unsubscribedAt
        : new Date(record.unsubscribedAt);
    items.push({
      email,
      unsubscribedAt: dateObj.toISOString(),
      isPresentOnOvh,
    });
  }

  // Surface OVH anomalies first, then sort newest unsubscribes first
  items.sort((a, b) => {
    if (a.isPresentOnOvh !== b.isPresentOnOvh) {
      return a.isPresentOnOvh ? -1 : 1;
    }
    return b.unsubscribedAt.localeCompare(a.unsubscribedAt);
  });

  return {
    items,
    counts: {
      all: items.length,
      presentOnOvh,
    },
  };
};

/**
 * Paginated, searchable Unsubscribes listing enriched with OVH presence detection.
 */
export const getUnsubscribes = async (req: Request, res: Response) => {
  try {
    const domain = "amcoeur.org";
    const mailingList = process.env.OVH_MAILING_LIST || "amcoeur";

    const page = Math.max(1, parseInt(String(req.query.page ?? "1"), 10) || 1);
    const rawLimit = parseInt(String(req.query.limit ?? "25"), 10) || 25;
    const limit = Math.min(100, Math.max(1, rawLimit));
    const search =
      typeof req.query.search === "string" ? req.query.search.trim().toLowerCase() : "";
    const onlyPresentOnOvh = req.query.onlyPresentOnOvh === "true";

    const [unsubscribes, ovhResult] = await Promise.all([
      Unsubscribe.find().sort({ unsubscribedAt: -1 }),
      getMailingListSubscribersWithMeta(domain, mailingList),
    ]);

    const { items, counts } = buildEnrichedUnsubscribes({
      unsubscribes,
      ovhSubscribers: ovhResult.subscribers,
    });

    const filtered = items.filter((item) => {
      if (onlyPresentOnOvh && !item.isPresentOnOvh) {
        return false;
      }
      if (search && !item.email.includes(search)) {
        return false;
      }
      return true;
    });

    const total = filtered.length;
    const pages = Math.max(1, Math.ceil(total / limit));
    const safePage = Math.min(page, pages);
    const start = (safePage - 1) * limit;
    const pageItems = filtered.slice(start, start + limit);

    const responseBody: PaginatedUnsubscribesResponse = {
      data: pageItems,
      counts,
      fetchedAt: ovhResult.fetchedAt,
      pagination: {
        total,
        page: safePage,
        limit,
        pages,
      },
    };

    return res.status(200).json(responseBody);
  } catch (err) {
    logger.error("Error in getUnsubscribes:", err);
    return res.status(500).send("Erreur lors de la récupération des désinscriptions");
  }
};

/**
 * Manually adds an email to Unsubscribes (blacklist) and immediately removes it from OVH if present.
 */
export const addUnsubscribe = async (req: Request, res: Response) => {
  try {
    const parsed = addUnsubscribeSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ message: parsed.error.issues[0]?.message || "Email invalide" });
    }

    const email = normalizeEmail(parsed.data.email);
    const domain = "amcoeur.org";
    const mailingList = process.env.OVH_MAILING_LIST || "amcoeur";

    const existing = await Unsubscribe.findOne({ email });
    const alreadyUnsubscribed = Boolean(existing);

    if (!alreadyUnsubscribed) {
      await Unsubscribe.findOneAndUpdate(
        { email },
        {
          $setOnInsert: {
            email,
            unsubscribedAt: new Date(),
          },
        },
        { upsert: true },
      );
    }

    const ovhRemoval = await removeFromMailingList(domain, mailingList, email);
    const removedFromOvh = !ovhRemoval.notFound;

    const responseBody: AddUnsubscribeResponse = {
      message: alreadyUnsubscribed
        ? "Cet email figurait déjà dans la liste noire"
        : "Email ajouté à la liste noire des désinscrits",
      email,
      alreadyUnsubscribed,
      removedFromOvh,
    };

    return res.status(alreadyUnsubscribed ? 200 : 201).json(responseBody);
  } catch (err) {
    logger.error("Error in addUnsubscribe:", err);
    return res.status(500).send("Erreur lors de l'ajout à la liste noire");
  }
};

/**
 * Removes an email from the Unsubscribes blacklist to restore sync eligibility.
 */
export const removeUnsubscribe = async (req: Request, res: Response) => {
  try {
    const rawEmail = Array.isArray(req.params.email)
      ? req.params.email[0]
      : req.params.email;
    const email = typeof rawEmail === "string" ? normalizeEmail(rawEmail) : "";
    if (!email) {
      return res.status(400).send("Email manquant");
    }

    const result = await Unsubscribe.deleteOne({ email });
    if (result.deletedCount === 0) {
      return res.status(404).send("Adresse introuvable dans la liste noire");
    }

    const responseBody: RemoveUnsubscribeResponse = {
      message: "Désinscription levée : l'adresse peut être réinscrite",
      email,
    };

    return res.status(200).json(responseBody);
  } catch (err) {
    logger.error("Error in removeUnsubscribe:", err);
    return res.status(500).send("Erreur lors de la suppression de la désinscription");
  }
};

/**
 * Export unsubscribed emails as CSV
 */
export const exportUnsubscribes = async (_req: Request, res: Response) => {
  try {
    const unsubscribes = await Unsubscribe.find().sort({ unsubscribedAt: -1 });
    
    const csvData = unsubscribes.map(u => ({
      email: u.email,
      date: u.unsubscribedAt.toISOString(),
    }));

    const csv = Papa.unparse(csvData, { delimiter: ";" });

    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", "attachment; filename=desinscriptions.csv");
    return res.status(200).send(csv);
  } catch (err) {
    logger.error("Error in exportUnsubscribes:", err);
    return res.status(500).send("Erreur lors de l'exportation des désinscriptions");
  }
};

/**
 * Export current OVH subscribers as CSV (supports optional `filter` and `search` query params)
 */
export const exportOVHList = async (req: Request, res: Response) => {
  try {
    const domain = "amcoeur.org";
    const mailingList = process.env.OVH_MAILING_LIST || "amcoeur";
    const filter = normalizeOvhSubscriberFilter(req.query?.filter);
    const search = typeof req.query?.search === "string" ? req.query.search : "";

    let csv: string;
    if (filter !== "all" || search.trim().length > 0) {
      const [ovhResult, contacts, unsubscribes] = await Promise.all([
        getMailingListSubscribersWithMeta(domain, mailingList),
        Contact.find().select("email firstName lastName"),
        Unsubscribe.find().select("email"),
      ]);
      const { items } = buildEnrichedOvhSubscribers({
        ovhSubscribers: ovhResult.subscribers,
        contacts,
        unsubscribedEmails: unsubscribes.map((u) => u.email),
      });
      const filtered = filterEnrichedSubscribers(items, filter, search);
      const csvData = filtered.map((item) => ({
        email: item.email,
        statut: item.status,
        prenom: item.firstName || "",
        nom: item.lastName || "",
      }));
      csv = Papa.unparse(csvData, { delimiter: ";" });
    } else {
      const subscribers = await getMailingListSubscribers(domain, mailingList);
      const csvData = subscribers.map((email) => ({ email }));
      csv = Papa.unparse(csvData, { delimiter: ";" });
    }

    res.setHeader("Content-Type", "text/csv");
    res.setHeader("Content-Disposition", `attachment; filename=liste_ovh_${mailingList}.csv`);
    return res.status(200).send(csv);
  } catch (err) {
    logger.error("Error in exportOVHList:", err);
    return res.status(500).send("Erreur lors de l'exportation de la liste OVH");
  }
};

/**
 * Get statistics and cross-referenced health audit for mailing list and local database
 */
export const getMailingListStats = async (_req: Request, res: Response) => {
  try {
    const payload = await buildMailingListStatsPayload(false);
    return res.status(200).json(payload);
  } catch (err) {
    logger.error("Error in getMailingListStats:", err);
    return res.status(500).send("Erreur lors de la récupération des statistiques");
  }
};

/**
 * Get the cross-referenced OVH mailing list health audit
 */
export const getOvhHealthAudit = async (req: Request, res: Response) => {
  try {
    const forceRefresh = req.query.forceRefresh === "true";
    const payload = await buildMailingListStatsPayload(forceRefresh);
    return res.status(200).json(payload.audit);
  } catch (err) {
    logger.error("Error in getOvhHealthAudit:", err);
    return res.status(500).send("Erreur lors de l'audit de la liste OVH");
  }
};

/**
 * Force-fetch OVH subscribers and remove all emails currently present in Unsubscribes
 * via a tracked background job protected by the distributed sync lock.
 */
export const purgeUnsubscribedFromOvh = async (_req: Request, res: Response) => {
  try {
    const domain = "amcoeur.org";
    const mailingList = process.env.OVH_MAILING_LIST || "amcoeur";

    // Always fetch fresh OVH data so recent manual uploads are included
    const [ovhResult, unsubscribes] = await Promise.all([
      getMailingListSubscribersWithMeta(domain, mailingList, { forceRefresh: true }),
      Unsubscribe.find().select("email"),
    ]);

    const unsubscribedSet = new Set(unsubscribes.map((u) => normalizeEmail(u.email)));
    const seen = new Set<string>();
    const toRemove: string[] = [];

    for (const rawEmail of ovhResult.subscribers) {
      const normalized = normalizeEmail(rawEmail);
      if (unsubscribedSet.has(normalized) && !seen.has(normalized)) {
        seen.add(normalized);
        toRemove.push(normalized);
      }
    }

    if (toRemove.length === 0) {
      const responseBody: PurgeUnsubscribedResponse = {
        message: "Aucun désinscrit présent sur OVH",
        jobId: null,
        totalToRemove: 0,
      };
      return res.status(200).json(responseBody);
    }

    const jobId = uuidv4();
    const lockAcquired = await acquireSyncLock(jobId);
    if (!lockAcquired) {
      const activeJobId = await getActiveSyncJobId();
      return res.status(409).json({
        message: "Une synchronisation est déjà en cours",
        activeJobId,
      });
    }

    try {
      await createSyncJob(jobId, toRemove.length);
    } catch (err) {
      await releaseSyncLock(jobId);
      throw err;
    }

    void executeSyncJob({
      jobId,
      domain,
      mailingList,
      toAdd: [],
      toRemove,
    });

    const responseBody: PurgeUnsubscribedResponse = {
      message: "Purge des désinscrits lancée en arrière-plan",
      jobId,
      totalToRemove: toRemove.length,
    };
    return res.status(202).json(responseBody);
  } catch (err) {
    logger.error("Error in purgeUnsubscribedFromOvh:", err);
    return res.status(500).send("Erreur lors de la purge des désinscrits sur OVH");
  }
};

/**
 * Get the status of a synchronization job
 */
export const getSyncStatus = async (req: Request, res: Response) => {
  try {
    const jobId = String(req.params.jobId || "");
    
    if (!jobId) {
      return res.status(400).send("Job ID manquant");
    }

    const job = await getSyncJob(jobId);
    
    if (!job) {
      return res.status(404).send("Job non trouvé");
    }

    return res.status(200).json(job);
  } catch (err) {
    logger.error("Error in getSyncStatus:", err);
    return res.status(500).send("Erreur lors de la récupération du statut");
  }
};

export interface ExecuteSyncJobParams {
  jobId: string;
  domain: string;
  mailingList: string;
  toAdd: string[];
  toRemove: string[];
  toRepatriate?: string[];
}

/**
 * Computes deduplicated, sorted nominative sync buckets and summary counts
 * across local Contacts, Unsubscribes, and current OVH subscribers.
 */
export const computeSyncPlan = (params: {
  contactEmails: string[];
  unsubscribedEmails: string[];
  ovhSubscribers: string[];
}): { summary: SyncSummary; buckets: SyncPreviewBuckets } => {
  const unsubscribedSet = new Set(
    params.unsubscribedEmails.map(normalizeEmail).filter(Boolean),
  );

  const seenOvh = new Set<string>();
  const ovhList: string[] = [];
  for (const rawEmail of params.ovhSubscribers) {
    const normalized = normalizeEmail(rawEmail);
    if (normalized && !seenOvh.has(normalized)) {
      seenOvh.add(normalized);
      ovhList.push(normalized);
    }
  }

  const seenContacts = new Set<string>();
  const ignoredUnsubscribed: string[] = [];
  const invalidLocalContacts: string[] = [];
  const toAdd: string[] = [];
  let alreadyInOvhCount = 0;

  for (const rawEmail of params.contactEmails) {
    const normalized = normalizeEmail(rawEmail);
    if (!normalized || seenContacts.has(normalized)) {
      continue;
    }
    seenContacts.add(normalized);

    if (unsubscribedSet.has(normalized)) {
      ignoredUnsubscribed.push(normalized);
      continue;
    }

    if (!isValidEmail(normalized)) {
      invalidLocalContacts.push(normalized);
      continue;
    }

    if (seenOvh.has(normalized)) {
      alreadyInOvhCount++;
    } else {
      toAdd.push(normalized);
    }
  }

  const unsubscribedToRemove: string[] = [];
  const ovhOnly: string[] = [];

  for (const email of ovhList) {
    if (unsubscribedSet.has(email)) {
      unsubscribedToRemove.push(email);
    } else if (!seenContacts.has(email)) {
      ovhOnly.push(email);
    }
  }

  toAdd.sort((a, b) => a.localeCompare(b));
  unsubscribedToRemove.sort((a, b) => a.localeCompare(b));
  ovhOnly.sort((a, b) => a.localeCompare(b));
  ignoredUnsubscribed.sort((a, b) => a.localeCompare(b));
  invalidLocalContacts.sort((a, b) => a.localeCompare(b));

  const buckets: SyncPreviewBuckets = {
    toAdd,
    unsubscribedToRemove,
    ovhOnly,
    ignoredUnsubscribed,
    invalidLocalContacts,
  };

  const summary: SyncSummary = {
    toAddCount: toAdd.length,
    toRemoveCount: unsubscribedToRemove.length,
    ovhOnlyCount: ovhOnly.length,
    ignoredUnsubscribedCount: ignoredUnsubscribed.length,
    invalidLocalContactsCount: invalidLocalContacts.length,
    alreadyInOvhCount,
  };

  return { summary, buckets };
};

/**
 * Executes the background OVH synchronization job:
 * - Tracks per-email failures in `failedItems`
 * - Invalidates Redis OVH cache once at batch end if OVH changed
 * - Always releases the concurrency lock in `finally`
 */
export const executeSyncJob = async ({
  jobId,
  domain,
  mailingList,
  toAdd,
  toRemove,
  toRepatriate = [],
}: ExecuteSyncJobParams): Promise<void> => {
  const totalActions = toAdd.length + toRemove.length + toRepatriate.length;
  const failedItems: SyncFailedItem[] = [];

  try {
    await updateSyncJob(jobId, { status: "processing" });
    let added = 0;
    let removed = 0;
    let repatriated = 0;
    let errors = 0;
    let processed = 0;

    for (const email of toAdd) {
      try {
        const result = await addSubscriberToMailingList(domain, mailingList, email, {
          invalidateCache: false,
        });
        if (!result.alreadyPresent) {
          added++;
        }
      } catch (error) {
        const reason = extractErrorMessage(error);
        logger.error(`Sync error (ADD) for ${email}:`, error);
        errors++;
        failedItems.push({ email, action: "add", reason });
      } finally {
        processed++;
        if (processed % 5 === 0 || processed === totalActions) {
          await updateSyncJob(jobId, {
            processed,
            added,
            removed,
            repatriated,
            errors,
            failedItems,
          });
        }
      }
    }

    for (const email of toRemove) {
      try {
        const result = await removeFromMailingList(domain, mailingList, email, {
          invalidateCache: false,
        });
        if (!result.notFound) {
          removed++;
        }
      } catch (error) {
        const reason = extractErrorMessage(error);
        logger.error(`Sync error (REMOVE) for ${email}:`, error);
        errors++;
        failedItems.push({ email, action: "remove", reason });
      } finally {
        processed++;
        if (processed % 5 === 0 || processed === totalActions) {
          await updateSyncJob(jobId, {
            processed,
            added,
            removed,
            repatriated,
            errors,
            failedItems,
          });
        }
      }
    }

    for (const email of toRepatriate) {
      try {
        const normalized = normalizeEmail(email);
        if (!isValidEmail(normalized)) {
          throw new Error("Format d'email invalide");
        }
        await Contact.findOneAndUpdate(
          { email: normalized },
          { $setOnInsert: { email: normalized } },
          { upsert: true, new: true },
        );
        repatriated++;
      } catch (error) {
        const reason = extractErrorMessage(error);
        logger.error(`Sync error (REPATRIATE) for ${email}:`, error);
        errors++;
        failedItems.push({ email, action: "repatriate", reason });
      } finally {
        processed++;
        if (processed % 5 === 0 || processed === totalActions) {
          await updateSyncJob(jobId, {
            processed,
            added,
            removed,
            repatriated,
            errors,
            failedItems,
          });
        }
      }
    }

    // Single OVH Redis cache invalidation at batch end if OVH changed
    if (added > 0 || removed > 0) {
      await invalidateMailingListCache(domain, mailingList);
    }

    await updateSyncJob(jobId, {
      status: "completed",
      processed,
      added,
      removed,
      repatriated,
      errors,
      failedItems,
    });
    logger.info(
      `Sync job ${jobId} completed: ${added} added, ${removed} removed, ${repatriated} repatriated, ${errors} errors.`,
    );
  } catch (err: unknown) {
    const errorMessage = extractErrorMessage(err);
    logger.error(`Fatal error in sync job ${jobId}:`, err);
    await updateSyncJob(jobId, {
      status: "failed",
      error: errorMessage,
      failedItems,
    });
  } finally {
    await releaseSyncLock(jobId);
  }
};

/**
 * Synchronize local database with OVH mailing list (supports nominative dry-run preview & composable actions).
 */
export const syncWithOVH = async (req: Request, res: Response) => {
  try {
    const domain = "amcoeur.org";
    const mailingList = process.env.OVH_MAILING_LIST || "amcoeur";
    const dryRun = req.query.dryRun === "true";

    const parsedOptions = syncOptionsSchema.safeParse(req.body ?? {});
    if (!parsedOptions.success) {
      return res.status(400).json({
        message:
          parsedOptions.error.issues[0]?.message ||
          "Options de synchronisation invalides",
      });
    }
    const options = parsedOptions.data;

    logger.info(
      `Starting ${dryRun ? "sync preview" : "sync"} for domain: ${domain}, list: ${mailingList}`,
    );

    const [contacts, unsubscribes, ovhResult] = await Promise.all([
      Contact.find(),
      Unsubscribe.find().select("email"),
      // Always force a fresh OVH fetch so sync never runs on stale cache
      getMailingListSubscribersWithMeta(domain, mailingList, {
        forceRefresh: true,
      }),
    ]);

    const { summary, buckets } = computeSyncPlan({
      contactEmails: contacts.map((c) => c.email),
      unsubscribedEmails: unsubscribes.map((u) => u.email),
      ovhSubscribers: ovhResult.subscribers,
    });

    if (dryRun) {
      const previewResponse: SyncDryRunResponse = {
        message: "Aperçu de la synchronisation",
        fetchedAt: ovhResult.fetchedAt,
        summary,
        buckets,
      };
      return res.status(200).json(previewResponse);
    }

    const toAdd = options.addLocalContacts ? buckets.toAdd : [];
    const toRemove = [
      ...(options.removeUnsubscribed ? buckets.unsubscribedToRemove : []),
      ...(options.ovhOnlyAction === "remove_from_ovh" ? buckets.ovhOnly : []),
    ];
    const toRepatriate =
      options.ovhOnlyAction === "repatriate_to_local" ? buckets.ovhOnly : [];

    const jobId = uuidv4();
    const lockAcquired = await acquireSyncLock(jobId);
    if (!lockAcquired) {
      const activeJobId = await getActiveSyncJobId();
      return res.status(409).json({
        message: "Une synchronisation est déjà en cours",
        activeJobId,
      });
    }

    const totalActions = toAdd.length + toRemove.length + toRepatriate.length;
    try {
      await createSyncJob(jobId, totalActions);
    } catch (err) {
      await releaseSyncLock(jobId);
      throw err;
    }

    void executeSyncJob({
      jobId,
      domain,
      mailingList,
      toAdd,
      toRemove,
      toRepatriate,
    });

    return res.status(202).json({
      message: "Synchronisation lancée en arrière-plan",
      jobId,
    });
  } catch (err) {
    logger.error("Error in syncWithOVH:", err);
    return res.status(500).send("Erreur lors de la synchronisation");
  }
};
