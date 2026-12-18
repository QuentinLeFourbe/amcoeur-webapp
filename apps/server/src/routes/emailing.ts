import { UserRole } from "@amcoeur/types";
import { Router } from "express";

import {
  exportOVHList,
  exportUnsubscribes,
  getMailingListStats,
  getOvhHealthAudit,
  getSyncStatus,
  purgeUnsubscribedFromOvh,
  refreshMailingList,
  removeSubscriber,
  sendCampaign,
  syncWithOVH,
} from "../controllers/emailing.js";
import upload from "../middlewares/files.js";
import { requiresPermission } from "../middlewares/login.js";

const router = Router();

router.get("/stats", requiresPermission(UserRole.EMAILING_MANAGER), getMailingListStats);
router.get("/audit", requiresPermission(UserRole.EMAILING_MANAGER), getOvhHealthAudit);
router.get("/sync/status/:jobId", requiresPermission(UserRole.EMAILING_MANAGER), getSyncStatus);
router.post("/refresh", requiresPermission(UserRole.EMAILING_MANAGER), refreshMailingList);
router.get("/export-unsubscribes", requiresPermission(UserRole.EMAILING_MANAGER), exportUnsubscribes);
router.get("/export-ovh", requiresPermission(UserRole.EMAILING_MANAGER), exportOVHList);
router.post("/sync", requiresPermission(UserRole.EMAILING_MANAGER), syncWithOVH);
router.post("/purge-unsubscribed", requiresPermission(UserRole.EMAILING_MANAGER), purgeUnsubscribedFromOvh);
router.delete("/subscriber/:email", requiresPermission(UserRole.EMAILING_MANAGER), removeSubscriber);

// Campaign sending route with multiple image uploads
router.post("/send-campaign", requiresPermission(UserRole.EMAILING_MANAGER), upload.any(), sendCampaign);

export default router;
