import "../../../i18n";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as contactApi from "../../api/contact";
import { OvhSyncSection } from "../OvhSyncSection";

vi.mock("../../api/contact", () => ({
  addOvhSubscriber: vi.fn(),
  addUnsubscribe: vi.fn(),
  bulkRemoveOvhSubscribers: vi.fn(),
  createContact: vi.fn(),
  deleteContact: vi.fn(),
  getContacts: vi.fn(),
  getMailingListStats: vi.fn(),
  getOvhSubscribers: vi.fn(),
  getSyncStatus: vi.fn(),
  getUnsubscribes: vi.fn(),
  importContacts: vi.fn(),
  purgeUnsubscribedFromOvh: vi.fn(),
  refreshMailingList: vi.fn(),
  removeSubscriber: vi.fn(),
  removeUnsubscribe: vi.fn(),
  repatriateOvhSubscribers: vi.fn(),
  sendEmailCampaign: vi.fn(),
  syncWithOVH: vi.fn(),
  updateContact: vi.fn(),
}));

const renderSection = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <OvhSyncSection />
    </QueryClientProvider>,
  );
};

describe("OvhSyncSection", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    localStorage.clear();
  });

  it("runs dry-run preview, opens confirmation modal, and tracks active sync job", async () => {
    vi.mocked(contactApi.syncWithOVH)
      .mockResolvedValueOnce({
        message: "Aperçu de la synchronisation",
        fetchedAt: "2026-12-18T10:00:00.000Z",
        summary: {
          toAddCount: 1,
          toRemoveCount: 0,
          ovhOnlyCount: 0,
          ignoredUnsubscribedCount: 0,
          invalidLocalContactsCount: 0,
          alreadyInOvhCount: 5,
        },
        buckets: {
          toAdd: ["new@example.com"],
          unsubscribedToRemove: [],
          ovhOnly: [],
          ignoredUnsubscribed: [],
          invalidLocalContacts: [],
        },
      })
      .mockResolvedValueOnce({
        message: "Synchronisation lancée en arrière-plan",
        jobId: "job-sync-55",
      });

    vi.mocked(contactApi.getSyncStatus).mockResolvedValue({
      id: "job-sync-55",
      status: "completed",
      total: 1,
      processed: 1,
      added: 1,
      removed: 0,
      repatriated: 0,
      errors: 0,
      failedItems: [],
    });

    renderSection();

    fireEvent.click(screen.getByText("1. Préparer la synchronisation OVH"));

    expect(
      await screen.findByText("Résultat de l'analyse (lecture fraîche OVH)"),
    ).toBeTruthy();

    fireEvent.click(screen.getByText("2. Lancer la synchronisation (1)"));
    expect(
      await screen.findByText("Confirmer la synchronisation OVH"),
    ).toBeTruthy();

    fireEvent.click(screen.getByText("Lancer (1 action(s))"));

    await waitFor(() => {
      expect(contactApi.syncWithOVH).toHaveBeenLastCalledWith(false, {
        removeUnsubscribed: true,
        addLocalContacts: true,
        ovhOnlyAction: "ignore",
      });
    });

    expect(localStorage.getItem("amcoeur_active_sync_job")).toBe("job-sync-55");
    expect(await screen.findByText("Synchronisation terminée !")).toBeTruthy();
  });
});
