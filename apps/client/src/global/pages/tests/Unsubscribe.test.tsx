import "../../../i18n";

import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { forwardRef, useImperativeHandle } from "react";
import { MemoryRouter } from "react-router";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as emailsApi from "../../api/emails";
import Unsubscribe from "../Unsubscribe";

const mockResetCaptcha = vi.fn();

vi.mock("react-google-recaptcha", () => {
  const MockReCAPTCHA = forwardRef(function MockReCAPTCHA(
    { onChange }: { onChange?: (token: string | null) => void },
    ref,
  ) {
    useImperativeHandle(ref, () => ({
      reset: mockResetCaptcha,
    }));
    return (
      <button
        type="button"
        data-testid="mock-captcha"
        onClick={() => onChange?.("valid-captcha-token")}
      >
        Complete captcha
      </button>
    );
  });

  return { default: MockReCAPTCHA };
});

vi.mock("../../api/emails", () => ({
  unsubscribeEmail: vi.fn(),
}));

describe("Unsubscribe page", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("pre-fills the email input from the ?email= query parameter", () => {
    render(
      <MemoryRouter initialEntries={["/unsubscribe?email=alice%40example.com"]}>
        <Unsubscribe />
      </MemoryRouter>,
    );

    const input = screen.getByPlaceholderText("Email") as HTMLInputElement;
    expect(input.value).toBe("alice@example.com");
  });

  it("shows confirmation when unsubscribe succeeds", async () => {
    vi.mocked(emailsApi.unsubscribeEmail).mockResolvedValue({} as never);

    render(
      <MemoryRouter initialEntries={["/unsubscribe?email=alice%40example.com"]}>
        <Unsubscribe />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByTestId("mock-captcha"));
    fireEvent.click(screen.getByRole("button", { name: "Me désinscrire" }));

    await waitFor(() => {
      expect(emailsApi.unsubscribeEmail).toHaveBeenCalledWith({
        email: "alice@example.com",
        token: "valid-captcha-token",
      });
    });

    const status = await screen.findByRole("status");
    expect(status.textContent).toContain(
      "Votre désinscription a bien été prise en compte",
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(mockResetCaptcha).toHaveBeenCalledTimes(1);
  });

  it("displays an error alert and resets reCAPTCHA when unsubscribe fails", async () => {
    vi.mocked(emailsApi.unsubscribeEmail).mockRejectedValue(
      new Error("Network error"),
    );

    render(
      <MemoryRouter initialEntries={["/unsubscribe?email=alice%40example.com"]}>
        <Unsubscribe />
      </MemoryRouter>,
    );

    fireEvent.click(screen.getByTestId("mock-captcha"));
    fireEvent.click(screen.getByRole("button", { name: "Me désinscrire" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain(
      "Une erreur est survenue lors de votre désinscription",
    );
    expect(screen.queryByRole("status")).toBeNull();
    expect(mockResetCaptcha).toHaveBeenCalledTimes(1);
  });
});
