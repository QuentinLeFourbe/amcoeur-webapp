import { UserRole } from "@amcoeur/types";
import { Router } from "express";

import {
  addOvhSubscriber,
  addUnsubscribe,
  bulkRemoveOvhSubscribers,
  exportOVHList,
  exportUnsubscribes,
  getCampaigns,
  getMailingListStats,
  getOvhHealthAudit,
  getOvhSubscribers,
  getSyncStatus,
  getUnsubscribes,
  purgeUnsubscribedFromOvh,
  refreshMailingList,
  removeSubscriber,
  removeUnsubscribe,
  repatriateOvhSubscribers,
  sendCampaign,
  syncWithOVH,
} from "../controllers/emailing.js";
import upload from "../middlewares/files.js";
import { requiresPermission } from "../middlewares/login.js";

const router = Router();

router.get("/stats", requiresPermission(UserRole.EMAILING_MANAGER), getMailingListStats);
router.get("/audit", requiresPermission(UserRole.EMAILING_MANAGER), getOvhHealthAudit);
router.get("/subscribers", requiresPermission(UserRole.EMAILING_MANAGER), getOvhSubscribers);
router.post("/subscribers", requiresPermission(UserRole.EMAILING_MANAGER), addOvhSubscriber);
router.post("/subscribers/bulk-remove", requiresPermission(UserRole.EMAILING_MANAGER), bulkRemoveOvhSubscribers);
router.post("/subscribers/repatriate", requiresPermission(UserRole.EMAILING_MANAGER), repatriateOvhSubscribers);
router.get("/unsubscribes", requiresPermission(UserRole.EMAILING_MANAGER), getUnsubscribes);
router.post("/unsubscribes", requiresPermission(UserRole.EMAILING_MANAGER), addUnsubscribe);
router.delete("/unsubscribes/:email", requiresPermission(UserRole.EMAILING_MANAGER), removeUnsubscribe);
router.get("/sync/status/:jobId", requiresPermission(UserRole.EMAILING_MANAGER), getSyncStatus);
router.post("/refresh", requiresPermission(UserRole.EMAILING_MANAGER), refreshMailingList);
router.get("/export-unsubscribes", requiresPermission(UserRole.EMAILING_MANAGER), exportUnsubscribes);
router.get("/export-ovh", requiresPermission(UserRole.EMAILING_MANAGER), exportOVHList);
router.post("/sync", requiresPermission(UserRole.EMAILING_MANAGER), syncWithOVH);
router.post("/purge-unsubscribed", requiresPermission(UserRole.EMAILING_MANAGER), purgeUnsubscribedFromOvh);
router.delete("/subscriber/:email", requiresPermission(UserRole.EMAILING_MANAGER), removeSubscriber);

// Campaign history and sending routes
router.get("/campaigns", requiresPermission(UserRole.EMAILING_MANAGER), getCampaigns);
router.post("/send-campaign", requiresPermission(UserRole.EMAILING_MANAGER), upload.any(), sendCampaign);

export default router;
