import "../../../i18n";

import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";

import { SyncPreview } from "../SyncPreview";
import { SyncProgress } from "../SyncProgress";

describe("SyncPreview", () => {
  const baseSummary = {
    toAddCount: 2,
    toRemoveCount: 1,
    ovhOnlyCount: 1,
    ignoredUnsubscribedCount: 1,
    invalidLocalContactsCount: 1,
    alreadyInOvhCount: 10,
  };

  const baseBuckets = {
    toAdd: ["alice@example.com", "bob@example.com"],
    unsubscribedToRemove: ["unsub@example.com"],
    ovhOnly: ["orphan@example.com"],
    ignoredUnsubscribed: ["ignored@example.com"],
    invalidLocalContacts: ["not-an-email"],
  };

  it("expands nominative email buckets and updates composable sync options", () => {
    const onChangeOptions = vi.fn();
    const onLaunch = vi.fn();

    render(
      <SyncPreview
        summary={baseSummary}
        buckets={baseBuckets}
        options={{
          addLocalContacts: true,
          removeUnsubscribed: true,
          ovhOnlyAction: "ignore",
        }}
        onChangeOptions={onChangeOptions}
        onLaunch={onLaunch}
        onCancel={vi.fn()}
        isLoading={false}
      />,
    );

    // Emails are collapsed initially
    expect(screen.queryByText("alice@example.com")).toBeNull();

    // Expand the toAdd bucket
    fireEvent.click(screen.getByText("Voir les emails (2)"));
    expect(screen.getByText("alice@example.com")).toBeTruthy();
    expect(screen.getByText("bob@example.com")).toBeTruthy();

    // Planned actions = 2 additions + 1 unsub removal = 3
    expect(screen.getByText("2. Lancer la synchronisation (3)")).toBeTruthy();

    // Select repatriate_to_local for ovhOnly
    fireEvent.click(screen.getByText("Rapatrier dans la base de contacts locale"));
    expect(onChangeOptions).toHaveBeenCalledWith({
      addLocalContacts: true,
      removeUnsubscribed: true,
      ovhOnlyAction: "repatriate_to_local",
    });

    fireEvent.click(screen.getByText("2. Lancer la synchronisation (3)"));
    expect(onLaunch).toHaveBeenCalledTimes(1);
  });

  it("disables launch button when no action is selected", () => {
    render(
      <SyncPreview
        summary={baseSummary}
        buckets={baseBuckets}
        options={{
          addLocalContacts: false,
          removeUnsubscribed: false,
          ovhOnlyAction: "ignore",
        }}
        onChangeOptions={vi.fn()}
        onLaunch={vi.fn()}
        onCancel={vi.fn()}
        isLoading={false}
      />,
    );

    const launchButton = screen
      .getByText("2. Lancer la synchronisation (0)")
      .closest("button") as HTMLButtonElement;
    expect(launchButton.disabled).toBe(true);
    expect(
      screen.getByText(
        "Sélectionnez au moins une action contenant des adresses à traiter.",
      ),
    ).toBeTruthy();
  });
});

describe("SyncProgress", () => {
  it("renders action breakdown including repatriated count and detailed failed items report", () => {
    const onClose = vi.fn();

    render(
      <SyncProgress
        jobStatus={{
          id: "job-77",
          status: "completed",
          total: 5,
          processed: 5,
          added: 2,
          removed: 1,
          repatriated: 1,
          errors: 1,
          failedItems: [
            {
              email: "boom@example.com",
              action: "add",
              reason: "OVH rate limit",
            },
          ],
        }}
        onClose={onClose}
      />,
    );

    expect(screen.getByText("Synchronisation terminée !")).toBeTruthy();
    expect(screen.getByText("Rapatriés local")).toBeTruthy();
    expect(screen.getByText("Détail des erreurs (1)")).toBeTruthy();
    expect(screen.getByText("boom@example.com")).toBeTruthy();
    expect(screen.getByText("Ajout OVH")).toBeTruthy();
    expect(screen.getByText("OVH rate limit")).toBeTruthy();

    fireEvent.click(screen.getByLabelText("Effacer le statut"));
    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
