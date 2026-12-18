import {
  AddOvhSubscriberConflictResponse,
  AddOvhSubscriberRequest,
  AddOvhSubscriberResponse,
  AddUnsubscribeRequest,
  AddUnsubscribeResponse,
  BulkRemoveOvhSubscribersRequest,
  BulkRemoveOvhSubscribersResponse,
  Contact,
  MailingListStatsResponse,
  OvhHealthAudit,
  OvhSubscriberFilter,
  OvhSubscriberItem,
  OvhSubscribersCounts,
  OvhSubscriberStatus,
  PaginatedOvhSubscribersResponse,
  PaginatedUnsubscribesResponse,
  PurgeUnsubscribedResponse,
  RemoveUnsubscribeResponse,
  RepatriateOvhSubscribersRequest,
  RepatriateOvhSubscribersResponse,
  UnsubscribeItem,
  UnsubscribesCounts,
} from "@amcoeur/types";

export type {
  AddOvhSubscriberConflictResponse,
  AddOvhSubscriberRequest,
  AddOvhSubscriberResponse,
  AddUnsubscribeRequest,
  AddUnsubscribeResponse,
  BulkRemoveOvhSubscribersRequest,
  BulkRemoveOvhSubscribersResponse,
  MailingListStatsResponse,
  OvhHealthAudit,
  OvhSubscriberFilter,
  OvhSubscriberItem,
  OvhSubscribersCounts,
  OvhSubscriberStatus,
  PaginatedOvhSubscribersResponse,
  PaginatedUnsubscribesResponse,
  PurgeUnsubscribedResponse,
  RemoveUnsubscribeResponse,
  RepatriateOvhSubscribersRequest,
  RepatriateOvhSubscribersResponse,
  UnsubscribeItem,
  UnsubscribesCounts,
};

export interface PaginatedContactsResponse {
  data: Contact[];
  pagination: {
    total: number;
    page: number;
    limit: number;
    pages: number;
  };
}

export interface ContactImportErrorDetail {
  row?: number;
  email?: string;
  error: string;
}

export interface ContactImportSummary {
  imported: number;
  updated: number;
  errors: number;
  details: ContactImportErrorDetail[];
}

export interface ContactImportResponse {
  message: string;
  summary: ContactImportSummary;
}

export interface SyncSummary {
  toAddCount: number;
  toRemoveCount: number;
  ignoredUnsubscribedCount: number;
  alreadyInOvhCount: number;
}

export interface SyncDryRunResponse {
  message: string;
  fetchedAt?: string;
  summary: SyncSummary;
}

export interface SyncStartResponse {
  message: string;
  jobId: string;
}

export type SyncResponse = SyncDryRunResponse | SyncStartResponse;

export interface SyncFailedItem {
  email: string;
  action: "add" | "remove";
  reason: string;
}

export interface SyncJobStatus {
  id: string;
  status: "pending" | "processing" | "completed" | "failed";
  total: number;
  processed: number;
  added: number;
  removed: number;
  errors: number;
  failedItems?: SyncFailedItem[];
  error?: string;
}

export const isSyncDryRunResponse = (
  data: SyncResponse | undefined,
): data is SyncDryRunResponse => {
  return !!data && "summary" in data;
};

export const isSyncStartResponse = (
  data: SyncResponse | undefined,
): data is SyncStartResponse => {
  return !!data && "jobId" in data;
};
