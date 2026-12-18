import { z } from "zod";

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
  sentToAdmin: boolean;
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

export const addUnsubscribeSchema = z.object({
  email: z.string().trim().email("Format d'email invalide"),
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
