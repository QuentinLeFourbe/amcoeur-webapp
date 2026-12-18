import { Contact, EmailCampaignDto } from "@amcoeur/types";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef } from "react";

import {
  createContact,
  deleteContact,
  getContacts,
  getMailingListStats,
  getSyncStatus,
  importContacts,
  purgeUnsubscribedFromOvh,
  refreshMailingList,
  removeSubscriber,
  sendEmailCampaign,
  syncWithOVH,
} from "../api/contact";

export const useGetContacts = (
  page: number,
  limit: number,
  search = "",
) => {
  return useQuery({
    queryKey: ["contacts", page, limit, search],
    queryFn: () => getContacts(page, limit, search),
  });
};

export const useCreateContact = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (contactData: Partial<Contact>) => createContact(contactData),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["contacts"] });
      void queryClient.invalidateQueries({ queryKey: ["mailing-list-stats"] });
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
    },
  });
};

export const useSyncWithOVH = () => {
  return useMutation({
    mutationFn: (dryRun: boolean) => syncWithOVH(dryRun),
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
    },
  });
};

export const useRemoveSubscriber = () => {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (email: string) => removeSubscriber(email),
    onSuccess: () => {
      void queryClient.invalidateQueries({ queryKey: ["mailing-list-stats"] });
    },
  });
};

export const useSendEmailCampaign = (options?: { onSuccess?: () => void }) => {
  return useMutation({
    mutationFn: (campaign: EmailCampaignDto) => sendEmailCampaign(campaign),
    onSuccess: () => {
      options?.onSuccess?.();
    },
  });
};
