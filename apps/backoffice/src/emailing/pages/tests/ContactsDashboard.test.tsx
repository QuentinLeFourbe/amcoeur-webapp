import "../../../i18n";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as contactApi from "../../api/contact";
import ContactsDashboard from "../ContactsDashboard";

vi.mock("../../api/contact", () => ({
  addOvhSubscriber: vi.fn(),
  addUnsubscribe: vi.fn(),
  bulkRemoveOvhSubscribers: vi.fn(),
  createContact: vi.fn(),
  deleteContact: vi.fn(),
  exportContacts: vi.fn(),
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
      <ContactsDashboard />
    </QueryClientProvider>,
  );
};

describe("ContactsDashboard", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(contactApi.getContacts).mockResolvedValue({
      data: [
        {
          _id: "c1",
          email: "alice@example.com",
          firstName: "Alice",
          lastName: "Dupont",
          phone: "0600000000",
          zipCode: "40000",
          city: "Mont-de-Marsan",
          address: "1 rue des Pins",
          mailingStatus: "subscribed_ovh",
          createdAt: new Date("2026-10-01T10:00:00.000Z"),
          updatedAt: new Date("2026-10-01T10:00:00.000Z"),
        },
        {
          _id: "c2",
          email: "bob@example.com",
          firstName: "Bob",
          lastName: "Martin",
          mailingStatus: "pending_sync",
          createdAt: new Date("2026-11-01T10:00:00.000Z"),
          updatedAt: new Date("2026-11-01T10:00:00.000Z"),
        },
        {
          _id: "c3",
          email: "claire@example.com",
          firstName: "Claire",
          lastName: "Durand",
          mailingStatus: "unsubscribed",
          createdAt: new Date("2026-12-01T10:00:00.000Z"),
          updatedAt: new Date("2026-12-01T10:00:00.000Z"),
        },
      ],
      counts: {
        all: 3,
        subscribed_ovh: 1,
        pending_sync: 1,
        unsubscribed: 1,
      },
      ovhStatusAvailable: true,
      pagination: {
        total: 3,
        page: 1,
        limit: 20,
        pages: 1,
      },
    });
  });

  it("renders contacts with mailing status badges and filters by status chip", async () => {
    renderPage();

    expect(await screen.findByText("alice@example.com")).toBeTruthy();
    expect(screen.getByText("Abonné sur OVH")).toBeTruthy();
    expect(screen.getByText("En attente")).toBeTruthy();
    expect(screen.getByText("Désinscrit")).toBeTruthy();

    fireEvent.click(screen.getByText("En attente de synchro"));

    await waitFor(() => {
      expect(contactApi.getContacts).toHaveBeenCalledWith(
        1,
        20,
        "",
        "pending_sync",
      );
    });
  });

  it("edits an existing contact including zipCode and address", async () => {
    vi.mocked(contactApi.updateContact).mockResolvedValue({
      _id: "c1",
      email: "alice@example.com",
      firstName: "Alice",
      lastName: "Dupont",
      phone: "0600000000",
      zipCode: "40100",
      city: "Dax",
      address: "2 avenue des Thermes",
      createdAt: new Date("2026-10-01T10:00:00.000Z"),
      updatedAt: new Date("2026-12-18T10:00:00.000Z"),
    });

    renderPage();

    const editButtons = await screen.findAllByLabelText("Modifier le contact");
    fireEvent.click(editButtons[0]);

    expect(await screen.findByText("Modifier le contact")).toBeTruthy();

    const zipInput = screen.getByLabelText("Code postal") as HTMLInputElement;
    const addressInput = screen.getByLabelText("Adresse") as HTMLInputElement;
    expect(zipInput.value).toBe("40000");
    expect(addressInput.value).toBe("1 rue des Pins");

    fireEvent.change(zipInput, { target: { value: "40100" } });
    fireEvent.change(screen.getByLabelText("Ville"), {
      target: { value: "Dax" },
    });
    fireEvent.change(addressInput, {
      target: { value: "2 avenue des Thermes" },
    });

    fireEvent.click(screen.getByText("Enregistrer"));

    await waitFor(() => {
      expect(contactApi.updateContact).toHaveBeenCalledWith("c1", {
        email: "alice@example.com",
        firstName: "Alice",
        lastName: "Dupont",
        phone: "0600000000",
        zipCode: "40100",
        city: "Dax",
        address: "2 avenue des Thermes",
      });
    });
  });

  it("displays import summary with expandable blacklisted contacts warning and row errors", async () => {
    vi.mocked(contactApi.importContacts).mockResolvedValue({
      message: "Importation terminée",
      summary: {
        imported: 2,
        updated: 1,
        errors: 1,
        blacklistedCount: 1,
        blacklistedEmails: ["claire@example.com"],
        details: [{ row: 4, email: "bad", error: "Format d'email invalide" }],
      },
    });

    const { container } = renderPage();
    await screen.findByText("alice@example.com");

    const fileInput = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    const file = new File(["email\nclaire@example.com\n"], "contacts.csv", {
      type: "text/csv",
    });
    fireEvent.change(fileInput, { target: { files: [file] } });

    expect(
      await screen.findByText(
        "Importation terminée : 2 nouveau(x), 1 mis à jour.",
      ),
    ).toBeTruthy();
    expect(
      screen.getByText(
        "1 contact(s) importé(s) figurent dans la liste noire des désinscrits et ne seront pas synchronisés vers OVH.",
      ),
    ).toBeTruthy();

    fireEvent.click(screen.getByText("Voir le détail des erreurs (1)"));
    expect(
      screen.getByText("Ligne 4: bad - Format d'email invalide"),
    ).toBeTruthy();
  });
});
