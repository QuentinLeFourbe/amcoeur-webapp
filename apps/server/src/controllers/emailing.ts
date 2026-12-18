import type {
  EmailBlock,
  EmailCampaignDto,
  EmailImageBlock,
  MailingListStatsResponse,
  OvhHealthAudit,
  PurgeUnsubscribedResponse,
} from "@amcoeur/types";
import { EmailBlockType } from "@amcoeur/types";
import type { Request, Response } from "express";
import fs from "fs";
import Papa from "papaparse";
import path from "path";
import { v4 as uuidv4 } from "uuid";

import Contact from "../models/contact.js";
import Unsubscribe from "../models/unsubscribe.js";
import { generateEmailHtml, generateEmailText } from "../services/emailGeneratorService.js";
import { processEmailImage } from "../services/imageProcessingService.js";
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
import { sendEmail } from "../services/mailService.js";
import { logger } from "../utils/logger.js";

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

const normalizeEmail = (email: string): string => email.toLowerCase().trim();

const isValidEmail = (email: string): boolean => EMAIL_REGEX.test(email);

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


/**
 * Handles the submission of an email campaign.
 * This controller performs several steps:
 * 1. Parses the campaign JSON data and uploaded files.
 * 2. Processes and resizes images to generate absolute public URLs.
 * 3. Uses the shared email-builder library to generate both HTML and Plain Text versions.
 * 4. Embeds the association's logo as a CID attachment for reliable display.
 * 5. Sends the final multi-part email via Nodemailer.
 * 
 * @param req - Express request with campaign body and image files
 * @param res - Express response
 */
export const sendCampaign = async (req: Request, res: Response) => {
  try {
    const campaignData = JSON.parse(req.body.campaign) as EmailCampaignDto;
    const files = req.files as Express.Multer.File[];
    
    const attachments: { filename: string; path: string; cid: string }[] = [];
    
    // 1. Add Amcoeur logo as CID attachment
    const logoPath = path.join(process.cwd(), "apps/server/assets/amcoeur_logo.jpg");
    if (fs.existsSync(logoPath)) {
      attachments.push({
        filename: "amcoeur_logo.jpg",
        path: logoPath,
        cid: "logo_amcoeur"
      });
    }

    // 2. Process images sequentially to generate absolute URLs
    let fileIndex = 0;
    const processedBlocks: EmailBlock[] = [];

    for (const block of campaignData.blocks) {
      if (block.type === EmailBlockType.IMAGE) {
        const imagesCount = block.images.length;
        const targetWidth = Math.floor(600 / imagesCount);
        const processedImages: EmailImageBlock['images'] = [];

        for (const img of block.images) {
          // If a new file was uploaded for this image slot
          if (files && files[fileIndex]) {
            const currentFile = files[fileIndex] as Express.Multer.File;
            const processed = await processEmailImage(currentFile, targetWidth);
            processedImages.push({ ...img, url: processed.url });
            fileIndex++;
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

    // 2. Define the recipient
    const target = campaignData.targetEmail || process.env.NEWSLETTER_TARGET_EMAIL;
    if (!target) {
      return res.status(400).send("Destinataire manquant (NEWSLETTER_TARGET_EMAIL non défini)");
    }

    // 3. Generate the HTML and Text versions using the library
    const baseUrl = process.env.API_URL || "https://api.amcoeur.org";
    const unsubscribeEmail = campaignData.targetEmail || "contact@amcoeur.org";
    const unsubscriptionUrl = `https://amcoeur.org/unsubscribe?email=${encodeURIComponent(unsubscribeEmail)}`;
    const contactEmail = process.env.CONTACT_EMAIL || "contactinfo@amcoeur.org";

    const [html, text] = await Promise.all([
      generateEmailHtml(processedBlocks, campaignData.subject, baseUrl, unsubscriptionUrl, contactEmail),
      generateEmailText(processedBlocks, campaignData.subject, unsubscriptionUrl, contactEmail)
    ]);

    // 4. Send the email via Nodemailer
    await sendEmail({
      to: target,
      subject: campaignData.subject,
      html: html,
      text: text,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      attachments: attachments as any,
    });

    return res.status(200).json({ message: "Campagne envoyée avec succès", target });
  } catch (err) {
    logger.error("Error in sendCampaign:", err);
    return res.status(500).send("Erreur lors de l'envoi de la campagne");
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

/**
 * Remove a single subscriber from the mailing list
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

    const domain = "amcoeur.org";
    const mailingList = process.env.OVH_MAILING_LIST || "amcoeur";

    await removeFromMailingList(domain, mailingList, email);

    await Unsubscribe.findOneAndUpdate(
      { email },
      { 
        $set: { 
          unsubscribedAt: new Date(),
          sentToAdmin: false
        } 
      },
      { upsert: true }
    );

    return res.status(200).send("Abonné supprimé et enregistré comme désinscrit");
  } catch (err) {
    logger.error("Error in removeSubscriber:", err);
    return res.status(500).send("Erreur lors de la suppression de l'abonné");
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
 * Export current OVH subscribers as CSV
 */
export const exportOVHList = async (_req: Request, res: Response) => {
  try {
    const domain = "amcoeur.org";
    const mailingList = process.env.OVH_MAILING_LIST || "amcoeur";

    const subscribers = await getMailingListSubscribers(domain, mailingList);
    
    const csvData = subscribers.map(email => ({ email }));
    const csv = Papa.unparse(csvData, { delimiter: ";" });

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
}

/**
 * Exécute le job de synchronisation OVH en arrière-plan :
 * - Enregistre les erreurs individuelles par email dans failedItems
 * - Invalide le cache Redis une seule fois en fin de traitement
 * - Libère systématiquement le verrou de concurrence dans finally
 */
export const executeSyncJob = async ({
  jobId,
  domain,
  mailingList,
  toAdd,
  toRemove,
}: ExecuteSyncJobParams): Promise<void> => {
  const totalActions = toAdd.length + toRemove.length;
  const failedItems: SyncFailedItem[] = [];

  try {
    await updateSyncJob(jobId, { status: "processing" });
    let added = 0;
    let removed = 0;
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
          await updateSyncJob(jobId, { processed, added, removed, errors, failedItems });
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
          await updateSyncJob(jobId, { processed, added, removed, errors, failedItems });
        }
      }
    }

    // Une seule invalidation du cache OVH à la fin du lot si des modifications ont eu lieu
    if (added > 0 || removed > 0) {
      await invalidateMailingListCache(domain, mailingList);
    }

    await updateSyncJob(jobId, {
      status: "completed",
      processed,
      added,
      errors,
      removed,
      failedItems,
    });
    logger.info(
      `Sync job ${jobId} completed: ${added} added, ${removed} removed, ${errors} errors.`,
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
 * Synchronize local database with OVH mailing list
 */
export const syncWithOVH = async (req: Request, res: Response) => {
  try {
    const domain = "amcoeur.org";
    const mailingList = process.env.OVH_MAILING_LIST || "amcoeur";
    const dryRun = req.query.dryRun === "true";

    logger.info(`Starting ${dryRun ? "sync preview" : "sync"} for domain: ${domain}, list: ${mailingList}`);
    
    const contacts = await Contact.find();
    
    const unsubscribes = await Unsubscribe.find().select("email");
    const unsubscribedEmails = new Set(unsubscribes.map(u => u.email.toLowerCase().trim()));

    // Lecture fraîche systématique depuis OVH pour ne pas travailler sur un cache périmé
    const { subscribers: currentOVHSubscribers, fetchedAt } =
      await getMailingListSubscribersWithMeta(domain, mailingList, {
        forceRefresh: true,
      });
    const ovhEmails = new Set(currentOVHSubscribers.map(e => e.toLowerCase().trim()));

    const isValidEmail = (email: string) => {
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
      return emailRegex.test(email);
    };

    const ignoredContacts = contacts.filter(c => 
      unsubscribedEmails.has(c.email.toLowerCase().trim())
    );
    const ignoredUnsubscribedCount = ignoredContacts.length;

    const activeLocalContacts = contacts.filter(c => {
      const email = c.email.toLowerCase().trim();
      return !unsubscribedEmails.has(email) && isValidEmail(email);
    });

    const alreadyInOvhCount = activeLocalContacts.filter(c => 
      ovhEmails.has(c.email.toLowerCase().trim())
    ).length;

    const toAdd = activeLocalContacts.filter(c => 
      !ovhEmails.has(c.email.toLowerCase().trim())
    );

    const toRemove = currentOVHSubscribers.filter(email => 
      unsubscribedEmails.has(email.toLowerCase().trim())
    );

    if (dryRun) {
      return res.status(200).json({
        message: "Aperçu de la synchronisation",
        fetchedAt,
        summary: {
          toAddCount: toAdd.length,
          toRemoveCount: toRemove.length,
          ignoredUnsubscribedCount,
          alreadyInOvhCount,
        }
      });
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

    const totalActions = toAdd.length + toRemove.length;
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
      toAdd: toAdd.map((c) => c.email),
      toRemove,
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
