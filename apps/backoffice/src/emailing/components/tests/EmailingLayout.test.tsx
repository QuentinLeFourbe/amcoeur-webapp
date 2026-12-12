import "../../../i18n";

import { UserRole } from "@amcoeur/types";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, Route, Routes } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { useCurrentUser } from "../../../global/hooks/useUser";
import {
  useGetMailingListStats,
  useRefreshMailingList,
} from "../../hooks/useContacts";
import { formatOvhFreshness } from "../../utils/formatRelativeTime";
import { EmailingLayout } from "../EmailingLayout";

vi.mock("../../../global/hooks/useUser", () => ({
  useCurrentUser: vi.fn(),
}));

vi.mock("../../hooks/useContacts", () => ({
  useGetMailingListStats: vi.fn(),
  useRefreshMailingList: vi.fn(),
}));

const renderLayout = (initialEntry = "/emailing") => {
  return render(
    <MemoryRouter initialEntries={[initialEntry]}>
      <Routes>
        <Route path="/emailing" element={<EmailingLayout />}>
          <Route index element={<div>Overview Content</div>} />
          <Route path="ovh" element={<div>OVH Content</div>} />
          <Route path="contacts" element={<div>Contacts Content</div>} />
          <Route path="desinscrits" element={<div>Unsubscribes Content</div>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );
};

describe("formatOvhFreshness", () => {
  const fakeT = ((key: string, opts?: { count?: number }) =>
    opts?.count !== undefined ? `${key}:${opts.count}` : key) as unknown as Parameters<
    typeof formatOvhFreshness
  >[1];

  it("handles missing or invalid dates", () => {
    expect(formatOvhFreshness(undefined, fakeT, 100_000)).toBe(
      "emailing.header.freshness.unknown",
    );
    expect(formatOvhFreshness("not-a-date", fakeT, 100_000)).toBe(
      "emailing.header.freshness.unknown",
    );
    expect(formatOvhFreshness(new Date(0).toISOString(), fakeT, 100_000)).toBe(
      "emailing.header.freshness.unknown",
    );
  });

  it("formats seconds, minutes, hours, and days accurately", () => {
    const now = Date.parse("2026-12-12T12:00:00.000Z");
    expect(
      formatOvhFreshness("2026-12-12T11:59:30.000Z", fakeT, now),
    ).toBe("emailing.header.freshness.justNow");
    expect(
      formatOvhFreshness("2026-12-12T11:45:00.000Z", fakeT, now),
    ).toBe("emailing.header.freshness.minutesAgo:15");
    expect(
      formatOvhFreshness("2026-12-12T09:00:00.000Z", fakeT, now),
    ).toBe("emailing.header.freshness.hoursAgo:3");
    expect(
      formatOvhFreshness("2026-12-10T12:00:00.000Z", fakeT, now),
    ).toBe("emailing.header.freshness.daysAgo:2");
  });
});

describe("EmailingLayout", () => {
  const mockRefreshMutate = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useRefreshMailingList).mockReturnValue({
      mutate: mockRefreshMutate,
      isPending: false,
      isError: false,
    } as unknown as ReturnType<typeof useRefreshMailingList>);
  });

  it("renders full header, OVH freshness, all 4 tabs with live badges, and triggers refresh for EMAILING_MANAGER", () => {
    vi.mocked(useCurrentUser).mockReturnValue({
      currentUser: {
        _id: "u1",
        email: "admin@amcoeur.org",
        fullname: "Admin",
        permissions: [UserRole.EMAILING_MANAGER],
      },
    } as unknown as ReturnType<typeof useCurrentUser>);

    vi.mocked(useGetMailingListStats).mockReturnValue({
      data: {
        ovh: {
          count: 142,
          name: "amcoeur",
          emails: [],
          fetchedAt: new Date().toISOString(),
        },
        db: {
          contactsCount: 210,
          unsubscribesCount: 12,
        },
      },
      isPending: false,
    } as unknown as ReturnType<typeof useGetMailingListStats>);

    renderLayout("/emailing");

    expect(useGetMailingListStats).toHaveBeenCalledWith(true);
    expect(screen.getByText("amcoeur@amcoeur.org")).toBeTruthy();
    expect(screen.getByText("OVH synchronisé à l'instant")).toBeTruthy();
    expect(screen.getByText("Composer une campagne")).toBeTruthy();

    expect(screen.getByText("Vue d'ensemble & Synchro")).toBeTruthy();
    expect(screen.getByText("Liste OVH")).toBeTruthy();
    expect(screen.getByText("Contacts locaux")).toBeTruthy();
    expect(screen.getByText("Désinscriptions")).toBeTruthy();

    expect(screen.getByText("142")).toBeTruthy();
    expect(screen.getByText("210")).toBeTruthy();
    expect(screen.getByText("12")).toBeTruthy();
    expect(screen.getByText("Overview Content")).toBeTruthy();

    fireEvent.click(screen.getByText("Rafraîchir OVH"));
    expect(mockRefreshMutate).toHaveBeenCalledTimes(1);
  });

  it("hides OVH controls/tabs and disables OVH stats fetch for CONTACT_MANAGER-only users", () => {
    vi.mocked(useCurrentUser).mockReturnValue({
      currentUser: {
        _id: "u2",
        email: "contacts@amcoeur.org",
        fullname: "Contacts Manager",
        permissions: [UserRole.CONTACT_MANAGER],
      },
    } as unknown as ReturnType<typeof useCurrentUser>);

    vi.mocked(useGetMailingListStats).mockReturnValue({
      data: undefined,
      isPending: false,
    } as unknown as ReturnType<typeof useGetMailingListStats>);

    renderLayout("/emailing/contacts");

    expect(useGetMailingListStats).toHaveBeenCalledWith(false);
    expect(screen.queryByText("amcoeur@amcoeur.org")).toBeNull();
    expect(screen.queryByText("Rafraîchir OVH")).toBeNull();
    expect(screen.queryByText("Composer une campagne")).toBeNull();
    expect(screen.queryByText("Liste OVH")).toBeNull();
    expect(screen.queryByText("Désinscriptions")).toBeNull();

    expect(screen.getByText("Contacts locaux")).toBeTruthy();
    expect(screen.getByText("Contacts Content")).toBeTruthy();
  });
});
