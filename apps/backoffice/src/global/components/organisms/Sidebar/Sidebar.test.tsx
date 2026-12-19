import { UserRole } from "@amcoeur/types";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router";
import { describe, expect, it, vi } from "vitest";

import { css } from "../../../../../styled-system/css";
import Sidebar from "./Sidebar";

vi.mock("../../../hooks/useUser", () => ({
  useCurrentUser: () => ({
    currentUser: {
      _id: "user-1",
      fullname: "Test User",
      email: "test@amcoeur.org",
      permissions: [UserRole.EMAILING_MANAGER],
    },
  }),
}));

vi.mock("usehooks-ts", () => ({
  useMediaQuery: () => true,
}));

function LocationProbe() {
  const location = useLocation();
  return <div data-testid="current-path">{location.pathname}</div>;
}

describe("Sidebar", () => {
  it("allows clicking an active section link to navigate back to its root page", () => {
    render(
      <MemoryRouter initialEntries={["/emailing/composer"]}>
        <Sidebar isUserInactive={false} />
        <LocationProbe />
      </MemoryRouter>,
    );

    const emailingLink = screen.getByRole("link", { name: "Emailing" });
    const disabledActiveClass = css({
      "&.link-active": {
        pointerEvents: "none",
      },
    });
    const defaultCursorActiveClass = css({
      "&.link-active": {
        cursor: "default",
      },
    });

    expect(emailingLink.className).toContain("link-active");
    expect(emailingLink.className).not.toContain(disabledActiveClass);
    expect(emailingLink.className).not.toContain(defaultCursorActiveClass);
    expect(screen.getByTestId("current-path").textContent).toBe(
      "/emailing/composer",
    );

    fireEvent.click(emailingLink);

    expect(screen.getByTestId("current-path").textContent).toBe("/emailing");
  });
});
