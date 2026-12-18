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
