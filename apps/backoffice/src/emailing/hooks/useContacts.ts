import { Contact, EmailCampaignDto } from "@amcoeur/types";
import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import {
  addOvhSubscriber,
  addUnsubscribe,
  bulkRemoveOvhSubscribers,
  createContact,
  deleteContact,
  getCampaigns,
  getContacts,
  getMailingListStats,
  getOvhSubscribers,
  getSyncStatus,
  getUnsubscribes,
  importContacts,
  purgeUnsubscribedFromOvh,
  refreshMailingList,
  removeSubscriber,
  removeUnsubscribe,
  repatriateOvhSubscribers,
  sendEmailCampaign,
  syncWithOVH,
  updateContact,
} from "../api/contact";
import {
  AddOvhSubscriberRequest,
  AddUnsubscribeRequest,
  BulkRemoveOvhSubscribersRequest,
  ContactMailingStatusFilter,
  OvhSubscriberFilter,
  RepatriateOvhSubscribersRequest,
  SendCampaignResponse,
  SyncOptionsInput,
  UpdateContactRequest,
} from "../types";

export const useGetContacts = (
  page: number,
  limit: number,
  search = "",
  status: ContactMailingStatusFilter = "all",
) => {
  return useQuery({
    queryKey: ["contacts", page, limit, search, status],
    queryFn: () => getContacts(page, limit, search, status),
    placeholderData: keepPreviousData,
  });
};

export const useCreateContact = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (contactData: Partial<Contact>) => createContact(contactData),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["contacts"] });
      void queryClient.invalidateQueries({ queryKey: ["mailing-list-stats"] });
      void queryClient.invalidateQueries({ queryKey: ["ovh-subscribers"] });
    },
  });
};

export const useUpdateContact = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({ id, data }: { id: string; data: UpdateContactRequest }) =>
      updateContact(id, data),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["contacts"] });
      void queryClient.invalidateQueries({ queryKey: ["mailing-list-stats"] });
      void queryClient.invalidateQueries({ queryKey: ["ovh-subscribers"] });
    },
  });
};

export const useDeleteContact = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (id: string) => deleteContact(id),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["contacts"] });
      void queryClient.invalidateQueries({ queryKey: ["mailing-list-stats"] });
      void queryClient.invalidateQueries({ queryKey: ["ovh-subscribers"] });
    },
  });
};

export const useGetMailingListStats = (enabled = true) => {
  return useQuery({
    queryKey: ["mailing-list-stats"],
    queryFn: getMailingListStats,
    enabled,
  });
};

export const useRefreshMailingList = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => refreshMailingList(),
    onSuccess: (data) => {
      queryClient.setQueryData(["mailing-list-stats"], data);
      void queryClient.invalidateQueries({ queryKey: ["ovh-subscribers"] });
      void queryClient.invalidateQueries({ queryKey: ["unsubscribes"] });
    },
  });
};

export const useGetOvhSubscribers = (
  page: number,
  limit: number,
  search = "",
  filter: OvhSubscriberFilter = "all",
) => {
  return useQuery({
    queryKey: ["ovh-subscribers", page, limit, search, filter],
    queryFn: () => getOvhSubscribers(page, limit, search, filter),
    placeholderData: keepPreviousData,
  });
};

export const useAddOvhSubscriber = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: AddOvhSubscriberRequest) => addOvhSubscriber(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["ovh-subscribers"] });
      void queryClient.invalidateQueries({ queryKey: ["mailing-list-stats"] });
      void queryClient.invalidateQueries({ queryKey: ["unsubscribes"] });
      void queryClient.invalidateQueries({ queryKey: ["contacts"] });
    },
  });
};

export const useBulkRemoveOvhSubscribers = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: BulkRemoveOvhSubscribersRequest) =>
      bulkRemoveOvhSubscribers(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["ovh-subscribers"] });
      void queryClient.invalidateQueries({ queryKey: ["mailing-list-stats"] });
      void queryClient.invalidateQueries({ queryKey: ["unsubscribes"] });
      void queryClient.invalidateQueries({ queryKey: ["contacts"] });
    },
  });
};

export const useRepatriateOvhSubscribers = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: RepatriateOvhSubscribersRequest) =>
      repatriateOvhSubscribers(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["ovh-subscribers"] });
      void queryClient.invalidateQueries({ queryKey: ["mailing-list-stats"] });
      void queryClient.invalidateQueries({ queryKey: ["contacts"] });
    },
  });
};

export const useGetUnsubscribes = (
  page: number,
  limit: number,
  search = "",
  onlyPresentOnOvh = false,
) => {
  return useQuery({
    queryKey: ["unsubscribes", page, limit, search, onlyPresentOnOvh],
    queryFn: () => getUnsubscribes(page, limit, search, onlyPresentOnOvh),
    placeholderData: keepPreviousData,
  });
};

export const useAddUnsubscribe = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (payload: AddUnsubscribeRequest) => addUnsubscribe(payload),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["unsubscribes"] });
      void queryClient.invalidateQueries({ queryKey: ["ovh-subscribers"] });
      void queryClient.invalidateQueries({ queryKey: ["mailing-list-stats"] });
      void queryClient.invalidateQueries({ queryKey: ["contacts"] });
    },
  });
};

export const useRemoveUnsubscribe = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (email: string) => removeUnsubscribe(email),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["unsubscribes"] });
      void queryClient.invalidateQueries({ queryKey: ["ovh-subscribers"] });
      void queryClient.invalidateQueries({ queryKey: ["mailing-list-stats"] });
      void queryClient.invalidateQueries({ queryKey: ["contacts"] });
    },
  });
};

export type SyncMutationVariables =
  | boolean
  | { dryRun: boolean; options?: SyncOptionsInput };

export const useSyncWithOVH = () => {
  return useMutation({
    mutationFn: (params: SyncMutationVariables) => {
      if (typeof params === "boolean") {
        return syncWithOVH(params);
      }
      return syncWithOVH(params.dryRun, params.options);
    },
  });
};

export const usePurgeUnsubscribed = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: () => purgeUnsubscribedFromOvh(),
    onSuccess: (data) => {
      // Refresh immediately if OVH was already clean (no background job started)
      if (!data.jobId) {
        void queryClient.invalidateQueries({ queryKey: ["mailing-list-stats"] });
      }
    },
  });
};

export const useSyncStatus = (jobId: string | null) => {
  const queryClient = useQueryClient();
  const invalidatedJobRef = useRef<string | null>(null);

  const query = useQuery({
    queryKey: ["sync-status", jobId],
    queryFn: () => getSyncStatus(jobId!),
    enabled: !!jobId,
    retry: false,
    refetchInterval: (q) => {
      const status = q.state.data?.status;
      if (status === "completed" || status === "failed" || q.state.status === "error") {
        return false;
      }
      return 2000;
    },
  });

  // Rafraîchit automatiquement les statistiques dès que le job de synchro se termine
  useEffect(() => {
    if (
      jobId &&
      query.data?.status === "completed" &&
      invalidatedJobRef.current !== jobId
    ) {
      invalidatedJobRef.current = jobId;
      void queryClient.invalidateQueries({ queryKey: ["mailing-list-stats"] });
      void queryClient.invalidateQueries({ queryKey: ["contacts"] });
      void queryClient.invalidateQueries({ queryKey: ["ovh-subscribers"] });
      void queryClient.invalidateQueries({ queryKey: ["unsubscribes"] });
    }
  }, [jobId, query.data?.status, queryClient]);

  return query;
};

export const useImportContacts = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (file: File) => importContacts(file),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["contacts"] });
      void queryClient.invalidateQueries({ queryKey: ["mailing-list-stats"] });
      void queryClient.invalidateQueries({ queryKey: ["ovh-subscribers"] });
    },
  });
};

export type RemoveSubscriberVariables =
  | string
  | { email: string; addToUnsubscribes?: boolean };

export const useRemoveSubscriber = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (params: RemoveSubscriberVariables) => {
      if (typeof params === "string") {
        return removeSubscriber(params, true);
      }
      return removeSubscriber(params.email, params.addToUnsubscribes ?? true);
    },
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["mailing-list-stats"] });
      void queryClient.invalidateQueries({ queryKey: ["ovh-subscribers"] });
      void queryClient.invalidateQueries({ queryKey: ["unsubscribes"] });
      void queryClient.invalidateQueries({ queryKey: ["contacts"] });
    },
  });
};

export const useGetCampaigns = (page = 1, limit = 10) => {
  return useQuery({
    queryKey: ["campaigns", page, limit],
    queryFn: () => getCampaigns(page, limit),
    placeholderData: keepPreviousData,
  });
};

export const useSendEmailCampaign = (options?: {
  onSuccess?: (data: SendCampaignResponse) => void;
  onError?: (error: unknown) => void;
}) => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (campaign: EmailCampaignDto) => sendEmailCampaign(campaign),
    onSuccess: (data) => {
      options?.onSuccess?.(data);
    },
    onError: (error) => {
      options?.onError?.(error);
    },
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: ["campaigns"] });
    },
  });
};
