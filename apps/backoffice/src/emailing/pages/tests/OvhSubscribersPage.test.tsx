import "../../../i18n";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { AxiosError, AxiosHeaders } from "axios";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as contactApi from "../../api/contact";
import OvhSubscribersPage from "../OvhSubscribersPage";

vi.mock("../../api/contact", () => ({
  addOvhSubscriber: vi.fn(),
  addUnsubscribe: vi.fn(),
  bulkRemoveOvhSubscribers: vi.fn(),
  createContact: vi.fn(),
  deleteContact: vi.fn(),
  exportOVHList: vi.fn(),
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

const renderPage = (initialEntry = "/emailing/ovh") => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={[initialEntry]}>
        <Routes>
          <Route path="/emailing/ovh" element={<OvhSubscribersPage />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe("OvhSubscribersPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(contactApi.getMailingListStats).mockResolvedValue({
      ovh: { count: 3, name: "amcoeur", fetchedAt: "2026-12-18T08:00:00.000Z" },
      db: { contactsCount: 1, unsubscribesCount: 1 },
    });
    vi.mocked(contactApi.getOvhSubscribers).mockResolvedValue({
      data: [
        {
          email: "unsub@example.com",
          status: "unsubscribed_on_ovh",
        },
        {
          email: "orphan@example.com",
          status: "ovh_only",
        },
        {
          email: "synced@example.com",
          status: "synced",
          contactId: "c1",
          firstName: "Alice",
          lastName: "Martin",
        },
      ],
      counts: {
        all: 3,
        synced: 1,
        unsubscribed_on_ovh: 1,
        ovh_only: 1,
      },
      fetchedAt: "2026-12-18T08:00:00.000Z",
      pagination: {
        total: 3,
        page: 1,
        limit: 25,
        pages: 1,
      },
    });
  });

  it("reads ?filter=unsubscribed from URL and renders enriched rows with statuses", async () => {
    renderPage("/emailing/ovh?filter=unsubscribed");

    await waitFor(() => {
      expect(contactApi.getOvhSubscribers).toHaveBeenCalledWith(
        1,
        25,
        "",
        "unsubscribed_on_ovh",
      );
    });

    expect(await screen.findByText("unsub@example.com")).toBeTruthy();
    expect(screen.getByText("Alice Martin")).toBeTruthy();
    expect(screen.getByText("Désinscrit sur OVH")).toBeTruthy();
    expect(screen.getAllByText("Uniquement sur OVH")).toHaveLength(2);
    expect(screen.getByText("Synchronisé")).toBeTruthy();
  });

  it("supports bulk selection and confirms OVH removal + RGPD blacklisting without OVH-only option", async () => {
    vi.mocked(contactApi.bulkRemoveOvhSubscribers).mockResolvedValue({
      message: "Suppression en lot terminée",
      removedCount: 2,
      blacklistedCount: 2,
      failed: [],
    });

    renderPage();

    const orphanCheckbox = await screen.findByLabelText(
      "Sélectionner orphan@example.com",
    );
    const syncedCheckbox = screen.getByLabelText(
      "Sélectionner synced@example.com",
    );

    fireEvent.click(orphanCheckbox);
    fireEvent.click(syncedCheckbox);

    expect(screen.getByText("2 abonné(s) sélectionné(s)")).toBeTruthy();

    fireEvent.click(screen.getByText("Désinscrire (2)"));
    expect(await screen.findByText("Désinscrire 2 abonné(s)")).toBeTruthy();
    expect(screen.queryByText("Retirer uniquement d'OVH")).toBeNull();

    fireEvent.click(screen.getByText("Confirmer la désinscription"));

    await waitFor(() => {
      expect(contactApi.bulkRemoveOvhSubscribers).toHaveBeenCalledWith({
        emails: ["orphan@example.com", "synced@example.com"],
        addToUnsubscribes: true,
      });
    });

    expect(
      await screen.findByText(
        "2 abonné(s) retiré(s) d'OVH et ajouté(s) aux désinscrits.",
      ),
    ).toBeTruthy();
  });

  it("unsubscribes a single OVH subscriber row via UserX button and confirmation modal", async () => {
    vi.mocked(contactApi.removeSubscriber).mockResolvedValue("ok");

    renderPage();

    const unsubscribeButtons = await screen.findAllByLabelText(
      "Désinscrire (retirer d'OVH et ajouter à la liste noire)",
    );
    fireEvent.click(unsubscribeButtons[0]);

    expect(await screen.findByText("Désinscrire un abonné")).toBeTruthy();
    fireEvent.click(screen.getByText("Confirmer la désinscription"));

    await waitFor(() => {
      expect(contactApi.removeSubscriber).toHaveBeenCalledWith(
        "unsub@example.com",
        true,
      );
    });

    expect(
      await screen.findByText(
        "1 abonné(s) retiré(s) d'OVH et ajouté(s) aux désinscrits.",
      ),
    ).toBeTruthy();
  });

  it("repatriates selected OVH-only subscribers to local contacts", async () => {
    vi.mocked(contactApi.repatriateOvhSubscribers).mockResolvedValue({
      message: "Rapatriement terminé",
      importedCount: 1,
      skippedExistingCount: 0,
      skippedUnsubscribedCount: 0,
      invalidCount: 0,
    });

    renderPage();

    const orphanCheckbox = await screen.findByLabelText(
      "Sélectionner orphan@example.com",
    );
    fireEvent.click(orphanCheckbox);

    fireEvent.click(screen.getByText("Rapatrier en local (1)"));

    await waitFor(() => {
      expect(contactApi.repatriateOvhSubscribers).toHaveBeenCalledWith({
        emails: ["orphan@example.com"],
      });
    });

    expect(
      await screen.findByText("1 contact(s) rapatrié(s) en base locale."),
    ).toBeTruthy();
  });

  it("blocks adding a blacklisted subscriber on 409 and allows explicit override", async () => {
    const conflictError = new AxiosError(
      "Conflict",
      "ERR_BAD_REQUEST",
      undefined,
      undefined,
      {
        status: 409,
        statusText: "Conflict",
        headers: {},
        config: { headers: new AxiosHeaders() },
        data: {
          code: "EMAIL_UNSUBSCRIBED",
          message: "Cet email figure dans la liste noire des désinscrits.",
          unsubscribedAt: "2026-10-15T10:00:00.000Z",
        },
      },
    );

    vi.mocked(contactApi.addOvhSubscriber)
      .mockRejectedValueOnce(conflictError)
      .mockResolvedValueOnce({
        message: "Abonné ajouté à la liste OVH",
        email: "blocked@example.com",
        alreadyPresent: false,
      });

    renderPage();

    fireEvent.click(await screen.findByText("Ajouter un abonné"));

    const emailInput = screen.getByLabelText("Adresse email *");
    fireEvent.change(emailInput, {
      target: { value: "blocked@example.com" },
    });

    fireEvent.click(screen.getByText("Ajouter à OVH"));

    expect(
      await screen.findByText(
        "Attention : adresse dans la liste noire des désinscrits",
      ),
    ).toBeTruthy();

    const overrideConfirmBtn = screen.getByText(
      "Lever la désinscription et ajouter",
    ) as HTMLButtonElement;
    expect(overrideConfirmBtn.disabled).toBe(true);

    const overrideCheckbox = screen.getByLabelText(
      "Je confirme que cette personne a demandé à se réinscrire (la retire de la liste noire).",
    );
    fireEvent.click(overrideCheckbox);
    expect(overrideConfirmBtn.disabled).toBe(false);

    fireEvent.click(overrideConfirmBtn);

    await waitFor(() => {
      expect(contactApi.addOvhSubscriber).toHaveBeenLastCalledWith({
        email: "blocked@example.com",
        allowUnsubscribedOverride: true,
      });
    });

    expect(
      await screen.findByText(
        "blocked@example.com a été ajouté à la liste OVH.",
      ),
    ).toBeTruthy();
  });

  it("displays an error banner with retry button instead of empty state when loading fails", async () => {
    vi.mocked(contactApi.getOvhSubscribers)
      .mockRejectedValueOnce(new Error("Service unavailable"))
      .mockResolvedValueOnce({
        data: [
          {
            email: "recovered@example.com",
            status: "synced",
            contactId: "c9",
            firstName: "Claire",
            lastName: "Durand",
          },
        ],
        counts: {
          all: 1,
          synced: 1,
          unsubscribed_on_ovh: 0,
          ovh_only: 0,
        },
        fetchedAt: "2026-12-18T09:00:00.000Z",
        pagination: {
          total: 1,
          page: 1,
          limit: 25,
          pages: 1,
        },
      });

    renderPage();

    expect(
      await screen.findByText(
        "Impossible de charger les abonnés OVH pour le moment.",
      ),
    ).toBeTruthy();
    expect(
      screen.queryByText("Aucun abonné OVH ne correspond à ces critères."),
    ).toBeNull();

    fireEvent.click(screen.getByText("Réessayer"));

    expect(await screen.findByText("recovered@example.com")).toBeTruthy();
  });
});
