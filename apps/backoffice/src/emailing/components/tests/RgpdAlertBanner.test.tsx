import "../../../i18n";

import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { RgpdAlertBanner } from "../RgpdAlertBanner";
import { StatsGrid } from "../StatsGrid";

describe("RgpdAlertBanner", () => {
  it("renders nothing when OVH has no unsubscribed emails and no active purge", () => {
    const { container } = render(
      <RgpdAlertBanner
        unsubscribedInOvh={[]}
        isPurging={false}
        purgeErrorMessage={null}
        alreadyCleanNotice={false}
        activePurgeJobId={null}
        purgeJobStatus={null}
        onConfirmPurge={vi.fn()}
        onClosePurgeStatus={vi.fn()}
      />,
    );

    expect(container.firstChild).toBeNull();
  });

  it("displays offending emails on toggle and triggers purge after modal confirmation", () => {
    const onConfirmPurge = vi.fn();
    render(
      <RgpdAlertBanner
        unsubscribedInOvh={["alice@example.com", "bob@example.com"]}
        isPurging={false}
        purgeErrorMessage={null}
        alreadyCleanNotice={false}
        activePurgeJobId={null}
        purgeJobStatus={null}
        onConfirmPurge={onConfirmPurge}
        onClosePurgeStatus={vi.fn()}
      />,
    );

    expect(
      screen.getByText("Alerte RGPD : 2 désinscrit(s) présent(s) sur la liste OVH"),
    ).toBeTruthy();

    fireEvent.click(screen.getByText("Voir les emails concernés (2)"));
    expect(screen.getAllByText("alice@example.com").length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByText("bob@example.com").length).toBeGreaterThanOrEqual(1);

    fireEvent.click(screen.getByText("Purger les désinscrits d'OVH"));
    fireEvent.click(screen.getByText("Purger 2 abonné(s)"));

    expect(onConfirmPurge).toHaveBeenCalledTimes(1);
  });
});

describe("StatsGrid", () => {
  it("renders clickable health KPI cards with RGPD alert state and drift breakdown", () => {
    render(
      <MemoryRouter>
        <StatsGrid
          isLoading={false}
          stats={{
            ovh: { count: 120, name: "amcoeur" },
            db: { contactsCount: 150, unsubscribesCount: 10 },
            audit: {
              ovhCount: 120,
              contactsCount: 150,
              unsubscribesCount: 10,
              unsubscribedInOvh: ["oops@example.com"],
              ovhOnlyCount: 4,
              pendingToOvhCount: 12,
              syncedCount: 115,
              fetchedAt: "2026-12-18T08:00:00.000Z",
            },
          }}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText("Action RGPD requise")).toBeTruthy();
    expect(screen.getByText("12 à envoyer · 4 uniquement OVH")).toBeTruthy();
    expect(screen.getByText("115 synchronisé(s) avec la base locale")).toBeTruthy();

    const links = screen.getAllByRole("link");
    const hrefs = links.map((link) => link.getAttribute("href"));
    expect(hrefs).toEqual([
      "/emailing/ovh",
      "/emailing/ovh?filter=unsubscribed",
      "/emailing/ovh?filter=ovh_only",
      "/emailing/contacts",
      "/emailing/desinscrits",
    ]);
  });

  it("renders RGPD compliant state when unsubscribedInOvh is empty", () => {
    render(
      <MemoryRouter>
        <StatsGrid
          isLoading={false}
          stats={{
            ovh: { count: 100, name: "amcoeur" },
            db: { contactsCount: 100, unsubscribesCount: 5 },
            audit: {
              ovhCount: 100,
              contactsCount: 100,
              unsubscribesCount: 5,
              unsubscribedInOvh: [],
              ovhOnlyCount: 0,
              pendingToOvhCount: 0,
              syncedCount: 100,
              fetchedAt: "2026-12-18T08:00:00.000Z",
            },
          }}
        />
      </MemoryRouter>,
    );

    expect(screen.getByText("Conforme RGPD")).toBeTruthy();
    expect(screen.getByText("Bases alignées")).toBeTruthy();
  });
});
