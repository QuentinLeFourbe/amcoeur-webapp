import "../../../i18n";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as contactApi from "../../api/contact";
import UnsubscribesPage from "../UnsubscribesPage";

vi.mock("../../api/contact", () => ({
  addOvhSubscriber: vi.fn(),
  addUnsubscribe: vi.fn(),
  bulkRemoveOvhSubscribers: vi.fn(),
  createContact: vi.fn(),
  deleteContact: vi.fn(),
  exportUnsubscribes: vi.fn(),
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

const renderPage = () => {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <UnsubscribesPage />
    </QueryClientProvider>,
  );
};

describe("UnsubscribesPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(contactApi.getUnsubscribes).mockResolvedValue({
      data: [
        {
          email: "anomaly@example.com",
          unsubscribedAt: "2026-11-10T10:00:00.000Z",
          sentToAdmin: true,
          isPresentOnOvh: true,
        },
        {
          email: "clean@example.com",
          unsubscribedAt: "2026-12-01T10:00:00.000Z",
          sentToAdmin: false,
          isPresentOnOvh: false,
        },
      ],
      counts: {
        all: 2,
        presentOnOvh: 1,
      },
      fetchedAt: "2026-12-18T09:00:00.000Z",
      pagination: {
        total: 2,
        page: 1,
        limit: 25,
        pages: 1,
      },
    });
  });

  it("renders unsubscribes with OVH anomaly badge and toggles onlyPresentOnOvh filter", async () => {
    renderPage();

    expect(await screen.findByText("anomaly@example.com")).toBeTruthy();
    expect(screen.getByText("clean@example.com")).toBeTruthy();
    expect(screen.getByText("Présent sur OVH (RGPD)")).toBeTruthy();
    expect(screen.getByText("Absent d'OVH")).toBeTruthy();
    expect(screen.getByText("Notifié")).toBeTruthy();
    expect(screen.getByText("En attente")).toBeTruthy();

    fireEvent.click(screen.getByText("Présents sur OVH (anomalies)"));

    await waitFor(() => {
      expect(contactApi.getUnsubscribes).toHaveBeenCalledWith(1, 25, "", true);
    });
  });

  it("purges an anomaly from OVH without re-writing Unsubscribes", async () => {
    vi.mocked(contactApi.removeSubscriber).mockResolvedValue(
      "Abonné retiré de la liste OVH",
    );

    renderPage();

    fireEvent.click(await screen.findByText("Purger d'OVH"));

    await waitFor(() => {
      expect(contactApi.removeSubscriber).toHaveBeenCalledWith(
        "anomaly@example.com",
        false,
      );
    });

    expect(
      await screen.findByText("anomaly@example.com a été retiré de la liste OVH."),
    ).toBeTruthy();
  });

  it("adds an email to the blacklist via modal and displays feedback", async () => {
    vi.mocked(contactApi.addUnsubscribe).mockResolvedValue({
      message: "Email ajouté à la liste noire des désinscrits",
      email: "optout@example.com",
      alreadyUnsubscribed: false,
      removedFromOvh: true,
    });

    renderPage();

    fireEvent.click(await screen.findByText("Ajouter à la liste noire"));

    const input = screen.getByLabelText("Adresse email *");
    fireEvent.change(input, { target: { value: "optout@example.com" } });

    const confirmButtons = screen.getAllByText("Ajouter à la liste noire");
    fireEvent.click(confirmButtons[confirmButtons.length - 1]);

    await waitFor(() => {
      expect(contactApi.addUnsubscribe).toHaveBeenCalledWith({
        email: "optout@example.com",
      });
    });

    expect(
      await screen.findByText(
        "optout@example.com a été ajouté à la liste noire et retiré de la liste OVH.",
      ),
    ).toBeTruthy();
  });

  it("lifts an unsubscribe after confirmation modal warning", async () => {
    vi.mocked(contactApi.removeUnsubscribe).mockResolvedValue({
      message: "Désinscription levée : l'adresse peut être réinscrite",
      email: "clean@example.com",
    });

    renderPage();

    const liftButtons = await screen.findAllByLabelText(
      "Lever la désinscription (retirer de la liste noire)",
    );
    fireEvent.click(liftButtons[1]);

    expect(await screen.findByText("Lever une désinscription")).toBeTruthy();
    expect(
      screen.getByText(
        "Vous êtes sur le point de retirer clean@example.com de la liste noire des désinscriptions.",
      ),
    ).toBeTruthy();

    fireEvent.click(screen.getByText("Lever la désinscription"));

    await waitFor(() => {
      expect(contactApi.removeUnsubscribe).toHaveBeenCalledWith(
        "clean@example.com",
      );
    });

    expect(
      await screen.findByText(
        "La désinscription de clean@example.com a été levée.",
      ),
    ).toBeTruthy();
  });

  it("shows error banner with retry button when loading fails", async () => {
    vi.mocked(contactApi.getUnsubscribes)
      .mockRejectedValueOnce(new Error("Network error"))
      .mockResolvedValueOnce({
        data: [
          {
            email: "recovered@example.com",
            unsubscribedAt: "2026-12-01T10:00:00.000Z",
            sentToAdmin: false,
            isPresentOnOvh: false,
          },
        ],
        counts: { all: 1, presentOnOvh: 0 },
        fetchedAt: "2026-12-18T09:00:00.000Z",
        pagination: { total: 1, page: 1, limit: 25, pages: 1 },
      });

    renderPage();

    expect(
      await screen.findByText(
        "Impossible de charger la liste des désinscriptions pour le moment.",
      ),
    ).toBeTruthy();

    fireEvent.click(screen.getByText("Réessayer"));

    expect(await screen.findByText("recovered@example.com")).toBeTruthy();
  });
});
