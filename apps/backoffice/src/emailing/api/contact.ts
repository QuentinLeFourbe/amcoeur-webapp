import { Contact, EmailCampaignDto } from "@amcoeur/types";
import axios from "axios";

import {
  ContactImportResponse,
  MailingListStatsResponse,
  PaginatedContactsResponse,
  PurgeUnsubscribedResponse,
  SyncJobStatus,
  SyncResponse,
} from "../types";

// --- Module Contacts (Base locale) ---

export const getContacts = async (
  page = 1,
  limit = 20,
  search = "",
): Promise<PaginatedContactsResponse> => {
  const response = await axios.get<PaginatedContactsResponse>(`/api/contacts`, {
    params: { page, limit, search },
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

export const syncWithOVH = async (dryRun = false): Promise<SyncResponse> => {
  const response = await axios.post<SyncResponse>(
    `/api/emailing/sync`,
    {},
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

export const removeSubscriber = async (email: string): Promise<string> => {
  const response = await axios.delete<string>(
    `/api/emailing/subscriber/${encodeURIComponent(email)}`,
    {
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

export const exportOVHList = async (): Promise<void> => {
  const response = await axios.get<Blob>(`/api/emailing/export-ovh`, {
    responseType: "blob",
    withCredentials: true,
  });
  downloadFile(response.data, "liste_ovh.csv");
};

/**
 * Envoie une campagne d'emailing avec ses blocs et ses images
 */
export const sendEmailCampaign = async (
  campaign: EmailCampaignDto,
): Promise<{ message: string; target: string }> => {
  const formData = new FormData();

  // On sépare les fichiers bruts pour l'upload Multer
  campaign.blocks.forEach((block) => {
    if (block.type === "IMAGE") {
      block.images.forEach((img) => {
        if (img.file) {
          formData.append("files", img.file);
        }
      });
    }
  });

  // On envoie le reste de la campagne en JSON stringifié
  // On nettoie les fichiers du JSON pour ne pas surcharger la requête
  const cleanedCampaign = {
    ...campaign,
    blocks: campaign.blocks.map((block) => {
      if (block.type === "IMAGE") {
        return {
          ...block,
          images: block.images.map((img) => ({
            url: img.url,
            caption: img.caption,
            maxHeight: img.maxHeight,
            aspectRatio: img.aspectRatio,
          })),
        };
      }
      return block;
    }),
  };

  formData.append("campaign", JSON.stringify(cleanedCampaign));

  const response = await axios.post<{ message: string; target: string }>(
    `/api/emailing/send-campaign`,
    formData,
    {
      headers: { "Content-Type": "multipart/form-data" },
      withCredentials: true,
    },
  );
  return response.data;
};
