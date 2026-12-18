import { UserRole } from "@amcoeur/types";
import { Router } from "express";

import {
  createContact,
  deleteContact,
  exportContacts,
  getContacts,
  importContacts,
  updateContact,
} from "../controllers/contact.js";
import { contactImportUpload } from "../middlewares/files.js";
import { requiresPermission } from "../middlewares/login.js";

const router = Router();

const requireContactsOrEmailingAccess = requiresPermission(
  UserRole.CONTACT_MANAGER,
  UserRole.EMAILING_MANAGER,
);

router.get("/", requireContactsOrEmailingAccess, getContacts);
router.post("/", requireContactsOrEmailingAccess, createContact);
router.get("/export", requireContactsOrEmailingAccess, exportContacts);
router.post(
  "/import",
  requireContactsOrEmailingAccess,
  contactImportUpload.single("file"),
  importContacts,
);
router.patch("/:id", requireContactsOrEmailingAccess, updateContact);
router.delete("/:id", requireContactsOrEmailingAccess, deleteContact);

export default router;
