import "../../../i18n";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes, useLocation } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as contactApi from "../../api/contact";
import CampaignsHistoryPage from "../CampaignsHistoryPage";

vi.mock("../../api/contact", () => ({
  getCampaigns: vi.fn(),
}));

const ComposerProbe = () => {
  const location = useLocation();
  const state = location.state as { duplicateFrom?: { subject: string } } | null;
  return <div data-testid="composer">{state?.duplicateFrom?.subject}</div>;
};

const renderPage = () => {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false } },
  });

  return render(
    <QueryClientProvider client={queryClient}>
      <MemoryRouter initialEntries={["/emailing/campagnes"]}>
        <Routes>
          <Route path="/emailing/campagnes" element={<CampaignsHistoryPage />} />
          <Route path="/emailing/composer" element={<ComposerProbe />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
};

describe("CampaignsHistoryPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("renders sent and failed campaigns with status and recipient badges", async () => {
    vi.mocked(contactApi.getCampaigns).mockResolvedValue({
      data: [
        {
          _id: "c1",
          subject: "Newsletter de décembre",
          blocks: [],
          target: "amcoeur@amcoeur.org",
          isTest: false,
          status: "sent",
          recipientCountSnapshot: 120,
          sentAt: "2026-12-10T10:00:00.000Z",
        },
        {
          _id: "c2",
          subject: "Essai raté",
          blocks: [],
          target: "tester@example.com",
          isTest: true,
          status: "failed",
          errorMessage: "SMTP down",
          sentAt: "2026-12-11T10:00:00.000Z",
        },
      ],
      pagination: { total: 2, page: 1, limit: 10, pages: 1 },
    });

    renderPage();

    expect(await screen.findByText("Newsletter de décembre")).toBeTruthy();
    expect(screen.getByText("Essai raté")).toBeTruthy();
    expect(screen.getByText("Envoyée")).toBeTruthy();
    expect(screen.getByText("Échec")).toBeTruthy();
    expect(screen.getByText("Diffusion")).toBeTruthy();
    expect(screen.getByText("Test")).toBeTruthy();
    expect(screen.getByText("120 destinataire(s)")).toBeTruthy();
    expect(screen.getByText("tester@example.com")).toBeTruthy();
  });

  it("shows an empty state when no campaign was sent yet", async () => {
    vi.mocked(contactApi.getCampaigns).mockResolvedValue({
      data: [],
      pagination: { total: 0, page: 1, limit: 10, pages: 1 },
    });

    renderPage();

    expect(
      await screen.findByText("Aucune campagne n'a encore été envoyée."),
    ).toBeTruthy();
  });

  it("navigates to the composer with the campaign to duplicate", async () => {
    vi.mocked(contactApi.getCampaigns).mockResolvedValue({
      data: [
        {
          _id: "c1",
          subject: "À dupliquer",
          blocks: [],
          target: "amcoeur@amcoeur.org",
          isTest: false,
          status: "sent",
          sentAt: "2026-12-10T10:00:00.000Z",
        },
      ],
      pagination: { total: 1, page: 1, limit: 10, pages: 1 },
    });

    renderPage();

    fireEvent.click(
      await screen.findByRole("button", { name: /Dupliquer dans le composeur/ }),
    );

    expect((await screen.findByTestId("composer")).textContent).toBe(
      "À dupliquer",
    );
  });

  it("shows an error with a retry action when loading fails", async () => {
    vi.mocked(contactApi.getCampaigns).mockRejectedValue(new Error("boom"));

    renderPage();

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Réessayer" })).toBeTruthy();
  });

  it("renders table skeleton rows and loading status while campaigns are pending", () => {
    vi.mocked(contactApi.getCampaigns).mockReturnValue(new Promise(() => {}));

    renderPage();

    expect(screen.getByText("Chargement des données...")).toBeTruthy();
    expect(
      screen.getByRole("progressbar", { name: "Chargement des données..." }),
    ).toBeTruthy();
    expect(screen.getAllByTestId("table-skeleton-row")).toHaveLength(5);
  });
});
