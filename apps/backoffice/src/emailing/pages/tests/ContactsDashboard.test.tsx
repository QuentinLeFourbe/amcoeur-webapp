import "../../../i18n";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as contactApi from "../../api/contact";
import {
  buildContactsImportTemplateCsv,
  CONTACTS_IMPORT_TEMPLATE_FILENAME,
} from "../../utils/contactsImportTemplate";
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
        invalid_email: 0,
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

  it("opens the import format guide modal, downloads the UTF-8 CSV template, and triggers file selection", async () => {
    const csv = buildContactsImportTemplateCsv();
    expect(csv.startsWith("\uFEFF")).toBe(true);
    expect(csv).toContain("nom;prenom;email;telephone;code_postal;ville;adresse");
    expect(csv).toContain("marie.dupont@exemple.fr");

    const createObjectUrlSpy = vi
      .spyOn(window.URL, "createObjectURL")
      .mockReturnValue("blob:mock-template");
    const revokeObjectUrlSpy = vi
      .spyOn(window.URL, "revokeObjectURL")
      .mockImplementation(() => undefined);

    const { container } = renderPage();
    await screen.findByText("alice@example.com");

    const fileInput = container.querySelector(
      'input[type="file"]',
    ) as HTMLInputElement;
    const inputClickSpy = vi.spyOn(fileInput, "click");

    fireEvent.click(screen.getByText("Importer (CSV/Excel)"));

    expect(
      await screen.findByText("Importer des contacts (CSV / Excel)"),
    ).toBeTruthy();
    expect(screen.getByText("Formats et séparateurs acceptés")).toBeTruthy();
    expect(screen.getByText("Obligatoire")).toBeTruthy();
    expect(screen.getByText("Comportement de l'importation")).toBeTruthy();

    const anchorClickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(() => undefined);

    fireEvent.click(screen.getByText("Télécharger un modèle CSV"));

    expect(createObjectUrlSpy).toHaveBeenCalledTimes(1);
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectUrlSpy).toHaveBeenCalledWith("blob:mock-template");
    expect(CONTACTS_IMPORT_TEMPLATE_FILENAME).toBe(
      "modele_import_contacts.csv",
    );

    fireEvent.click(screen.getByText("Choisir un fichier"));
    expect(inputClickSpy).toHaveBeenCalledTimes(1);

    anchorClickSpy.mockRestore();
    createObjectUrlSpy.mockRestore();
    revokeObjectUrlSpy.mockRestore();
  });

  it("displays an error banner when exporting local contacts fails", async () => {
    vi.mocked(contactApi.exportContacts).mockRejectedValueOnce(
      new Error("Export failed"),
    );

    renderPage();
    await screen.findByText("alice@example.com");

    fireEvent.click(screen.getByText("Exporter CSV"));

    expect(
      await screen.findByText(
        "Impossible d'exporter les contacts locaux pour le moment.",
      ),
    ).toBeTruthy();
  });

  it("allows unsubscribing non-unsubscribed local contacts with confirmation modal", async () => {
    vi.mocked(contactApi.addUnsubscribe).mockResolvedValue({
      message: "Email ajouté à la liste noire des désinscrits",
      email: "alice@example.com",
      alreadyUnsubscribed: false,
      removedFromOvh: true,
    });

    renderPage();
    await screen.findByText("alice@example.com");

    // Visible only for alice (subscribed_ovh) and bob (pending_sync), hidden for claire (unsubscribed)
    const unsubscribeButtons = screen.getAllByLabelText(
      "Désinscrire (liste noire RGPD et retrait OVH)",
    );
    expect(unsubscribeButtons).toHaveLength(2);

    fireEvent.click(unsubscribeButtons[0]);

    expect(await screen.findByText("Désinscrire le contact")).toBeTruthy();
    expect(
      screen.getByText(
        "Voulez-vous vraiment désinscrire alice@example.com de la newsletter ?",
      ),
    ).toBeTruthy();

    fireEvent.click(screen.getByText("Confirmer la désinscription"));

    await waitFor(() => {
      expect(contactApi.addUnsubscribe).toHaveBeenCalledWith({
        email: "alice@example.com",
      });
    });

    expect(
      await screen.findByText(
        "alice@example.com a été ajouté à la liste noire et retiré de la liste OVH.",
      ),
    ).toBeTruthy();
  });

  it("shows invalid_email badge and filter chip when malformed contacts exist and hides unsubscribe action", async () => {
    vi.mocked(contactApi.getContacts).mockResolvedValue({
      data: [
        {
          _id: "c1",
          email: "alice@example.com",
          firstName: "Alice",
          lastName: "Dupont",
          mailingStatus: "subscribed_ovh",
          createdAt: new Date("2026-10-01T10:00:00.000Z"),
          updatedAt: new Date("2026-10-01T10:00:00.000Z"),
        },
        {
          _id: "c4",
          email: "mylène.dori2@orange.fr",
          firstName: "Mylène",
          lastName: "Dori",
          mailingStatus: "invalid_email",
          createdAt: new Date("2026-12-10T10:00:00.000Z"),
          updatedAt: new Date("2026-12-10T10:00:00.000Z"),
        },
      ],
      counts: {
        all: 2,
        subscribed_ovh: 1,
        pending_sync: 0,
        unsubscribed: 0,
        invalid_email: 1,
      },
      ovhStatusAvailable: true,
      pagination: { total: 2, page: 1, limit: 20, pages: 1 },
    });

    renderPage();

    expect(await screen.findByText("mylène.dori2@orange.fr")).toBeTruthy();
    expect(screen.getByText("Email invalide")).toBeTruthy();
    expect(screen.getByText("Emails invalides")).toBeTruthy();

    // Unsubscribe action is hidden for invalid_email rows (only visible for alice)
    const unsubscribeButtons = screen.getAllByLabelText(
      "Désinscrire (liste noire RGPD et retrait OVH)",
    );
    expect(unsubscribeButtons).toHaveLength(1);

    fireEvent.click(screen.getByText("Emails invalides"));
    await waitFor(() => {
      expect(contactApi.getContacts).toHaveBeenCalledWith(
        1,
        20,
        "",
        "invalid_email",
      );
    });
  });
});
