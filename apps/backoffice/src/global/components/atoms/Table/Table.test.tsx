import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import Table, { TableSkeletonRows } from "./Table";

describe("Table", () => {
  it("renders cleanly with no busy or progress indicators when idle", () => {
    const { container } = render(
      <Table>
        <thead>
          <tr>
            <th>Nom</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Alice</td>
          </tr>
        </tbody>
      </Table>,
    );

    expect(screen.getByText("Alice")).toBeTruthy();
    expect(screen.queryByRole("progressbar")).toBeNull();
    expect(container.firstElementChild?.getAttribute("aria-busy")).toBeNull();
  });

  it("renders skeleton rows and busy progressbar during initial loading", () => {
    const { container } = render(
      <Table isLoading loadingLabel="Chargement des contacts...">
        <thead>
          <tr>
            <th>Nom</th>
            <th>Email</th>
            <th>Ville</th>
          </tr>
        </thead>
        <tbody>
          <TableSkeletonRows columns={3} rows={4} />
        </tbody>
      </Table>,
    );

    expect(
      screen.getByRole("progressbar", { name: "Chargement des contacts..." }),
    ).toBeTruthy();
    expect(container.firstElementChild?.getAttribute("aria-busy")).toBe("true");
    expect(container.firstElementChild?.getAttribute("data-loading")).toBe(
      "true",
    );

    const skeletonRows = screen.getAllByTestId("table-skeleton-row");
    expect(skeletonRows).toHaveLength(4);
    expect(skeletonRows[0]?.querySelectorAll("td")).toHaveLength(3);
  });

  it("keeps rows visible with fetching progressbar during background refetch", () => {
    const { container } = render(
      <Table isFetching loadingLabel="Mise à jour en cours...">
        <thead>
          <tr>
            <th>Nom</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <td>Alice</td>
          </tr>
        </tbody>
      </Table>,
    );

    expect(screen.getByText("Alice")).toBeTruthy();
    expect(
      screen.getByRole("progressbar", { name: "Mise à jour en cours..." }),
    ).toBeTruthy();
    expect(container.firstElementChild?.getAttribute("aria-busy")).toBe("true");
    expect(container.firstElementChild?.getAttribute("data-fetching")).toBe(
      "true",
    );
  });
});
