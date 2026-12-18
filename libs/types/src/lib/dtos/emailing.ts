import { z } from "zod";

import type { Contact } from "../contact.js";
import type {
  EmailBlockType,
  EmailButtonAlign,
  EmailButtonVariant,
  ImageAspectRatio,
  ImageClickAction,
  ImageDisplaySize,
} from "../emailCampaign.js";

/**
 * Cross-referenced health audit across OVH subscribers, local Contacts, and Unsubscribes.
 */
export interface OvhHealthAudit {
  ovhCount: number;
  contactsCount: number;
  unsubscribesCount: number;
  unsubscribedInOvh: string[];
  ovhOnlyCount: number;
  pendingToOvhCount: number;
  syncedCount: number;
  fetchedAt: string;
}

/**
 * Response payload returned by `/api/emailing/stats` and `/api/emailing/refresh`.
 */
export interface MailingListStatsResponse {
  ovh: {
    count: number;
    name: string;
    emails: string[];
    fetchedAt: string;
  };
  db: {
    contactsCount: number;
    unsubscribesCount: number;
  };
  audit: OvhHealthAudit;
}

/**
 * Response payload returned by `POST /api/emailing/purge-unsubscribed`.
 */
export interface PurgeUnsubscribedResponse {
  message: string;
  jobId: string | null;
  totalToRemove: number;
}

export type OvhSubscriberStatus = "synced" | "unsubscribed_on_ovh" | "ovh_only";

export type OvhSubscriberFilter = "all" | OvhSubscriberStatus;

export interface OvhSubscriberItem {
  email: string;
  status: OvhSubscriberStatus;
  contactId?: string;
  firstName?: string;
  lastName?: string;
}

export interface OvhSubscribersCounts {
  all: number;
  synced: number;
  unsubscribed_on_ovh: number;
  ovh_only: number;
}

export interface PaginatedOvhSubscribersResponse {
  data: OvhSubscriberItem[];
  counts: OvhSubscribersCounts;
  fetchedAt: string;
  pagination: {
    total: number;
    page: number;
    limit: number;
    pages: number;
  };
}

export const addOvhSubscriberSchema = z.object({
  email: z.string().trim().email("Format d'email invalide"),
  allowUnsubscribedOverride: z.boolean().optional().default(false),
});

export type AddOvhSubscriberRequest = z.input<typeof addOvhSubscriberSchema>;

export interface AddOvhSubscriberResponse {
  message: string;
  email: string;
  alreadyPresent: boolean;
}

export interface AddOvhSubscriberConflictResponse {
  code: "EMAIL_UNSUBSCRIBED";
  message: string;
  unsubscribedAt: string;
}

export const bulkRemoveOvhSubscribersSchema = z.object({
  emails: z.array(z.string().trim().min(1)).min(1, "Au moins un email est requis"),
  addToUnsubscribes: z.boolean().default(false),
});

export type BulkRemoveOvhSubscribersRequest = z.input<
  typeof bulkRemoveOvhSubscribersSchema
>;

export interface BulkRemoveOvhSubscribersResponse {
  message: string;
  removedCount: number;
  blacklistedCount: number;
  failed: { email: string; reason: string }[];
}

export const repatriateOvhSubscribersSchema = z.object({
  emails: z.array(z.string().trim().min(1)).min(1, "Au moins un email est requis"),
});

export type RepatriateOvhSubscribersRequest = z.input<
  typeof repatriateOvhSubscribersSchema
>;

export interface RepatriateOvhSubscribersResponse {
  message: string;
  importedCount: number;
  skippedExistingCount: number;
  skippedUnsubscribedCount: number;
  invalidCount: number;
}

export interface UnsubscribeItem {
  email: string;
  unsubscribedAt: string;
  isPresentOnOvh: boolean;
}

export interface UnsubscribesCounts {
  all: number;
  presentOnOvh: number;
}

export interface PaginatedUnsubscribesResponse {
  data: UnsubscribeItem[];
  counts: UnsubscribesCounts;
  fetchedAt: string;
  pagination: {
    total: number;
    page: number;
    limit: number;
    pages: number;
  };
}

const DELIVERABLE_EMAIL_SCHEMA = z.string().trim().email();
const PERMISSIVE_EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

/**
 * Returns true when the value contains non-ASCII or control characters (e.g. accented letters).
 */
export const hasNonAsciiCharacters = (value: string): boolean => {
  for (let i = 0; i < value.length; i++) {
    const code = value.charCodeAt(i);
    if (code < 0x20 || code > 0x7e) {
      return true;
    }
  }
  return false;
};

/**
 * Validates that an email address is strict ASCII and deliverable to OVH / standard mail providers.
 */
export const isDeliverableEmail = (email: string): boolean => {
  const normalized = email.trim();
  if (!normalized || hasNonAsciiCharacters(normalized)) {
    return false;
  }
  return DELIVERABLE_EMAIL_SCHEMA.safeParse(normalized).success;
};

/**
 * Permissive check for unsubscribe/cleanup actions so legacy accented emails
 * already stored in MongoDB or OVH can always be blacklisted or removed.
 */
export const isPermissiveEmail = (email: string): boolean =>
  PERMISSIVE_EMAIL_REGEX.test(email.trim());

export const addUnsubscribeSchema = z.object({
  email: z
    .string()
    .trim()
    .refine(isPermissiveEmail, "Format d'email invalide"),
});

export type AddUnsubscribeRequest = z.input<typeof addUnsubscribeSchema>;

export interface AddUnsubscribeResponse {
  message: string;
  email: string;
  alreadyUnsubscribed: boolean;
  removedFromOvh: boolean;
}

export interface RemoveUnsubscribeResponse {
  message: string;
  email: string;
}

export const ovhOnlyActionSchema = z.enum([
  "ignore",
  "repatriate_to_local",
  "remove_from_ovh",
]);

export type OvhOnlyAction = z.infer<typeof ovhOnlyActionSchema>;

export const syncOptionsSchema = z.object({
  removeUnsubscribed: z.boolean().optional().default(true),
  addLocalContacts: z.boolean().optional().default(true),
  ovhOnlyAction: ovhOnlyActionSchema.optional().default("ignore"),
});

export type SyncOptions = z.infer<typeof syncOptionsSchema>;
export type SyncOptionsInput = z.input<typeof syncOptionsSchema>;

export type SyncFailedAction = "add" | "remove" | "repatriate";

export interface SyncFailedItem {
  email: string;
  action: SyncFailedAction;
  reason: string;
}

export interface SyncPreviewBuckets {
  toAdd: string[];
  unsubscribedToRemove: string[];
  ovhOnly: string[];
  ignoredUnsubscribed: string[];
  invalidLocalContacts: string[];
}

export interface SyncSummary {
  toAddCount: number;
  toRemoveCount: number;
  ovhOnlyCount: number;
  ignoredUnsubscribedCount: number;
  invalidLocalContactsCount: number;
  alreadyInOvhCount: number;
}

export interface SyncDryRunResponse {
  message: string;
  fetchedAt: string;
  summary: SyncSummary;
  buckets: SyncPreviewBuckets;
}

export interface SyncStartResponse {
  message: string;
  jobId: string;
}

export type SyncResponse = SyncDryRunResponse | SyncStartResponse;

export interface SyncJobStatus {
  id: string;
  status: "pending" | "processing" | "completed" | "failed";
  total: number;
  processed: number;
  added: number;
  removed: number;
  repatriated: number;
  errors: number;
  failedItems?: SyncFailedItem[];
  error?: string;
}

export type ContactMailingStatus =
  | "subscribed_ovh"
  | "pending_sync"
  | "unsubscribed"
  | "invalid_email";

export type ContactMailingStatusFilter = "all" | ContactMailingStatus;

export interface EnrichedContact extends Contact {
  mailingStatus: ContactMailingStatus;
}

export interface ContactMailingStatusCounts {
  all: number;
  subscribed_ovh: number;
  pending_sync: number;
  unsubscribed: number;
  invalid_email: number;
}

export interface PaginatedContactsResponse {
  data: EnrichedContact[];
  counts: ContactMailingStatusCounts;
  ovhStatusAvailable: boolean;
  pagination: {
    total: number;
    page: number;
    limit: number;
    pages: number;
  };
}

export const updateContactSchema = z.object({
  email: z.string().trim().email("Format d'email invalide").optional(),
  firstName: z.string().trim().optional(),
  lastName: z.string().trim().optional(),
  phone: z.string().trim().optional(),
  zipCode: z.string().trim().optional(),
  city: z.string().trim().optional(),
  address: z.string().trim().optional(),
});

export type UpdateContactRequest = z.input<typeof updateContactSchema>;

export interface ContactImportErrorDetail {
  row?: number;
  email?: string;
  error: string;
}

export interface ContactImportSummary {
  imported: number;
  updated: number;
  errors: number;
  blacklistedCount: number;
  blacklistedEmails: string[];
  details: ContactImportErrorDetail[];
}

export interface ContactImportResponse {
  message: string;
  summary: ContactImportSummary;
}

export type CampaignStatus = "sent" | "failed";

export interface CampaignImageSnapshot {
  url?: string;
  aspectRatio?: ImageAspectRatio;
  displaySize?: ImageDisplaySize;
  maxHeight?: number;
  caption?: string;
  clickAction?: ImageClickAction;
  linkUrl?: string;
  showZoomHint?: boolean;
}

export type CampaignBlockSnapshot =
  | { type: EmailBlockType.TITLE; content: string }
  | { type: EmailBlockType.TEXT; content: string }
  | { type: EmailBlockType.IMAGE; images: CampaignImageSnapshot[] }
  | {
      type: EmailBlockType.BUTTON;
      label: string;
      url: string;
      variant?: EmailButtonVariant;
      align?: EmailButtonAlign;
    };

export interface CampaignHistoryItem {
  _id: string;
  subject: string;
  blocks: CampaignBlockSnapshot[];
  target: string;
  isTest: boolean;
  status: CampaignStatus;
  errorMessage?: string;
  recipientCountSnapshot?: number;
  sentBy?: string;
  sentAt: string;
}

export interface PaginatedCampaignsResponse {
  data: CampaignHistoryItem[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    pages: number;
  };
}

export interface SendCampaignResponse {
  message: string;
  target: string;
  isTest: boolean;
  campaignId?: string;
}
