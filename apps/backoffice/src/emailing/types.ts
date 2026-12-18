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
  OvhOnlyAction,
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
  SyncDryRunResponse,
  SyncFailedAction,
  SyncFailedItem,
  SyncJobStatus,
  SyncOptions,
  SyncOptionsInput,
  SyncPreviewBuckets,
  SyncResponse,
  SyncStartResponse,
  SyncSummary,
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
  OvhOnlyAction,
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
  SyncDryRunResponse,
  SyncFailedAction,
  SyncFailedItem,
  SyncJobStatus,
  SyncOptions,
  SyncOptionsInput,
  SyncPreviewBuckets,
  SyncResponse,
  SyncStartResponse,
  SyncSummary,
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
