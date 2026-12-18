import { Contact, EmailCampaignDto } from "@amcoeur/types";
import axios from "axios";

import {
  AddOvhSubscriberRequest,
  AddOvhSubscriberResponse,
  AddUnsubscribeRequest,
  AddUnsubscribeResponse,
  BulkRemoveOvhSubscribersRequest,
  BulkRemoveOvhSubscribersResponse,
  ContactImportResponse,
  ContactMailingStatusFilter,
  MailingListStatsResponse,
  OvhSubscriberFilter,
  PaginatedCampaignsResponse,
  PaginatedContactsResponse,
  PaginatedOvhSubscribersResponse,
  PaginatedUnsubscribesResponse,
  PurgeUnsubscribedResponse,
  RemoveUnsubscribeResponse,
  RepatriateOvhSubscribersRequest,
  RepatriateOvhSubscribersResponse,
  SendCampaignResponse,
  SyncJobStatus,
  SyncOptionsInput,
  SyncResponse,
  UpdateContactRequest,
} from "../types";

// --- Module Contacts (Base locale) ---

export const getContacts = async (
  page = 1,
  limit = 20,
  search = "",
  status: ContactMailingStatusFilter = "all",
): Promise<PaginatedContactsResponse> => {
  const response = await axios.get<PaginatedContactsResponse>(`/api/contacts`, {
    params: { page, limit, search, status },
    withCredentials: true,
  });
  return response.data;
};

export const createContact = async (
  contactData: Partial<Contact>,
): Promise<Contact> => {
  const response = await axios.post<Contact>(`/api/contacts`, contactData, {
    withCredentials: true,
  });
  return response.data;
};

export const updateContact = async (
  id: string,
  contactData: UpdateContactRequest,
): Promise<Contact> => {
  const response = await axios.patch<Contact>(
    `/api/contacts/${encodeURIComponent(id)}`,
    contactData,
    {
      withCredentials: true,
    },
  );
  return response.data;
};

export const deleteContact = async (id: string): Promise<string> => {
  const response = await axios.delete<string>(`/api/contacts/${encodeURIComponent(id)}`, {
    withCredentials: true,
  });
  return response.data;
};

export const importContacts = async (
  file: File,
): Promise<ContactImportResponse> => {
  const formData = new FormData();
  formData.append("file", file);
  const response = await axios.post<ContactImportResponse>(
    `/api/contacts/import`,
    formData,
    {
      headers: { "Content-Type": "multipart/form-data" },
      withCredentials: true,
    },
  );
  return response.data;
};

// --- Module Emailing (OVH / Mailing List / Campagnes) ---

export const getMailingListStats = async (): Promise<MailingListStatsResponse> => {
  const response = await axios.get<MailingListStatsResponse>(
    `/api/emailing/stats`,
    {
      withCredentials: true,
    },
  );
  return response.data;
};

export const refreshMailingList = async (): Promise<MailingListStatsResponse> => {
  const response = await axios.post<MailingListStatsResponse>(
    `/api/emailing/refresh`,
    {},
    {
      withCredentials: true,
    },
  );
  return response.data;
};

export const syncWithOVH = async (
  dryRun = false,
  options?: SyncOptionsInput,
): Promise<SyncResponse> => {
  const response = await axios.post<SyncResponse>(
    `/api/emailing/sync`,
    options ?? {},
    {
      params: { dryRun },
      withCredentials: true,
    },
  );
  return response.data;
};

export const purgeUnsubscribedFromOvh = async (): Promise<PurgeUnsubscribedResponse> => {
  const response = await axios.post<PurgeUnsubscribedResponse>(
    `/api/emailing/purge-unsubscribed`,
    {},
    {
      withCredentials: true,
    },
  );
  return response.data;
};

export const getSyncStatus = async (jobId: string): Promise<SyncJobStatus> => {
  const response = await axios.get<SyncJobStatus>(
    `/api/emailing/sync/status/${encodeURIComponent(jobId)}`,
    {
      withCredentials: true,
    },
  );
  return response.data;
};

export const getOvhSubscribers = async (
  page = 1,
  limit = 25,
  search = "",
  filter: OvhSubscriberFilter = "all",
): Promise<PaginatedOvhSubscribersResponse> => {
  const response = await axios.get<PaginatedOvhSubscribersResponse>(
    `/api/emailing/subscribers`,
    {
      params: { page, limit, search, filter },
      withCredentials: true,
    },
  );
  return response.data;
};

export const addOvhSubscriber = async (
  payload: AddOvhSubscriberRequest,
): Promise<AddOvhSubscriberResponse> => {
  const response = await axios.post<AddOvhSubscriberResponse>(
    `/api/emailing/subscribers`,
    payload,
    {
      withCredentials: true,
    },
  );
  return response.data;
};

export const bulkRemoveOvhSubscribers = async (
  payload: BulkRemoveOvhSubscribersRequest,
): Promise<BulkRemoveOvhSubscribersResponse> => {
  const response = await axios.post<BulkRemoveOvhSubscribersResponse>(
    `/api/emailing/subscribers/bulk-remove`,
    payload,
    {
      withCredentials: true,
    },
  );
  return response.data;
};

export const repatriateOvhSubscribers = async (
  payload: RepatriateOvhSubscribersRequest,
): Promise<RepatriateOvhSubscribersResponse> => {
  const response = await axios.post<RepatriateOvhSubscribersResponse>(
    `/api/emailing/subscribers/repatriate`,
    payload,
    {
      withCredentials: true,
    },
  );
  return response.data;
};

export const getUnsubscribes = async (
  page = 1,
  limit = 25,
  search = "",
  onlyPresentOnOvh = false,
): Promise<PaginatedUnsubscribesResponse> => {
  const response = await axios.get<PaginatedUnsubscribesResponse>(
    `/api/emailing/unsubscribes`,
    {
      params: { page, limit, search, onlyPresentOnOvh },
      withCredentials: true,
    },
  );
  return response.data;
};

export const addUnsubscribe = async (
  payload: AddUnsubscribeRequest,
): Promise<AddUnsubscribeResponse> => {
  const response = await axios.post<AddUnsubscribeResponse>(
    `/api/emailing/unsubscribes`,
    payload,
    {
      withCredentials: true,
    },
  );
  return response.data;
};

export const removeUnsubscribe = async (
  email: string,
): Promise<RemoveUnsubscribeResponse> => {
  const response = await axios.delete<RemoveUnsubscribeResponse>(
    `/api/emailing/unsubscribes/${encodeURIComponent(email)}`,
    {
      withCredentials: true,
    },
  );
  return response.data;
};

export const removeSubscriber = async (
  email: string,
  addToUnsubscribes = true,
): Promise<string> => {
  const response = await axios.delete<string>(
    `/api/emailing/subscriber/${encodeURIComponent(email)}`,
    {
      params: { addToUnsubscribes },
      withCredentials: true,
    },
  );
  return response.data;
};

const downloadFile = (data: BlobPart, filename: string) => {
  const url = window.URL.createObjectURL(new Blob([data]));
  const link = document.createElement("a");
  link.href = url;
  link.setAttribute("download", filename);
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.URL.revokeObjectURL(url);
};

export const exportUnsubscribes = async (): Promise<void> => {
  const response = await axios.get<Blob>(`/api/emailing/export-unsubscribes`, {
    responseType: "blob",
    withCredentials: true,
  });
  downloadFile(response.data, "desinscriptions.csv");
};

export const exportContacts = async (): Promise<void> => {
  const response = await axios.get<Blob>(`/api/contacts/export`, {
    responseType: "blob",
    withCredentials: true,
  });
  downloadFile(response.data, "contacts_locaux.csv");
};

export const exportOVHList = async (options?: {
  filter?: OvhSubscriberFilter;
  search?: string;
}): Promise<void> => {
  const response = await axios.get<Blob>(`/api/emailing/export-ovh`, {
    params: {
      ...(options?.filter && options.filter !== "all"
        ? { filter: options.filter }
        : {}),
      ...(options?.search?.trim() ? { search: options.search.trim() } : {}),
    },
    responseType: "blob",
    withCredentials: true,
  });
  const suffix =
    options?.filter && options.filter !== "all" ? `_${options.filter}` : "";
  downloadFile(response.data, `liste_ovh${suffix}.csv`);
};

export const getCampaigns = async (
  page = 1,
  limit = 10,
): Promise<PaginatedCampaignsResponse> => {
  const response = await axios.get<PaginatedCampaignsResponse>(
    `/api/emailing/campaigns`,
    {
      params: { page, limit },
      withCredentials: true,
    },
  );
  return response.data;
};

/**
 * Sends an email campaign with its blocks and uploaded image files.
 */
export const sendEmailCampaign = async (
  campaign: EmailCampaignDto,
): Promise<SendCampaignResponse> => {
  const formData = new FormData();

  // Extract raw File objects for Multer upload and record the exact image slot of each file
  // ("<blockIndex>.<imageIndex>") so the server never mixes uploaded and reused images.
  const fileSlots: string[] = [];
  campaign.blocks.forEach((block, blockIndex) => {
    if (block.type === "IMAGE") {
      block.images.forEach((img, imageIndex) => {
        if (img.file) {
          formData.append("files", img.file);
          fileSlots.push(`${blockIndex}.${imageIndex}`);
        }
      });
    }
  });
  formData.append("fileSlots", JSON.stringify(fileSlots));

  // Serialize campaign payload without File blobs
  const cleanedCampaign = {
    ...campaign,
    blocks: campaign.blocks.map((block) => {
      if (block.type === "IMAGE") {
        return {
          ...block,
          images: block.images.map((img) => ({
            url: img.url,
            caption: img.caption,
            displaySize: img.displaySize,
            maxHeight: img.maxHeight,
            aspectRatio: img.aspectRatio,
            clickAction: img.clickAction,
            linkUrl: img.linkUrl,
            showZoomHint: img.showZoomHint,
          })),
        };
      }
      return block;
    }),
  };

  formData.append("campaign", JSON.stringify(cleanedCampaign));

  const response = await axios.post<SendCampaignResponse>(
    `/api/emailing/send-campaign`,
    formData,
    {
      headers: { "Content-Type": "multipart/form-data" },
      withCredentials: true,
    },
  );
  return response.data;
};
