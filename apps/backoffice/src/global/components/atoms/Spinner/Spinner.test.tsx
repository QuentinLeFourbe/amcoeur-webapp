import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";

import Spinner, { resolveSpinnerColor } from "./Spinner";

describe("Spinner", () => {
  it("resolves Panda theme color tokens into valid SVG hex colors", () => {
    expect(resolveSpinnerColor()).toBe("#e11d48");
    expect(resolveSpinnerColor("amcoeurRose")).toBe("#e11d48");
    expect(resolveSpinnerColor("amcoeurPale")).toBe("#fda4af");
    expect(resolveSpinnerColor("white")).toBe("#ffffff");
    expect(resolveSpinnerColor("currentColor")).toBe("currentColor");
    expect(resolveSpinnerColor("#123456")).toBe("#123456");
  });

  it("renders an SVG icon with a valid hex stroke when passed amcoeurRose", () => {
    const { container } = render(<Spinner color="amcoeurRose" size={24} />);
    const svg = container.querySelector("svg");

    expect(svg).toBeTruthy();
    expect(svg?.getAttribute("stroke")).toBe("#e11d48");
  });

  it("exposes accessible status semantics when a label is provided", () => {
    render(<Spinner label="Chargement en cours" />);

    expect(
      screen.getByRole("status", { name: "Chargement en cours" }),
    ).toBeTruthy();
  });
});
