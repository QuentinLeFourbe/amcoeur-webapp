import { UserRole } from "@amcoeur/types";
import { QueryClientProvider } from "@tanstack/react-query";
import { render, screen, waitFor } from "@testing-library/react";
import axios, { AxiosError, AxiosHeaders } from "axios";
import { createMemoryRouter, RouterProvider } from "react-router";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import router from "../../../routes";
import { handleUnauthorizedResponse } from "../../api/axios";
import { queryClient, shouldRetryQuery } from "../../api/queryClient";
import { CURRENT_USER_ENDPOINT } from "../../api/users";
import RouterHydrateFallback from "../../components/template/RouterHydrateFallback/RouterHydrateFallback";
import {
  userMustBeAuthedLoader,
  userMustNotBeAuthedLoader,
} from "../auth";

const createAxiosError = (status: number, url: string): AxiosError => {
  const headers = new AxiosHeaders();
  const config = { url, headers };
  return new AxiosError(
    `Request failed with status code ${status}`,
    AxiosError.ERR_BAD_REQUEST,
    config,
    undefined,
    {
      status,
      statusText: status === 401 ? "Unauthorized" : "Error",
      headers,
      config,
      data: { message: "Unauthorized" },
    },
  );
};

describe("backoffice auth routing and 401 handling", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    queryClient.clear();
    window.history.replaceState({}, "", "/");
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  describe("shouldRetryQuery", () => {
    it("never retries 401 or 403 Axios errors", () => {
      expect(shouldRetryQuery(0, createAxiosError(401, CURRENT_USER_ENDPOINT))).toBe(false);
      expect(shouldRetryQuery(0, createAxiosError(403, "/api/emailing/stats"))).toBe(false);
    });

    it("retries transient 500 errors up to 3 times", () => {
      const serverError = createAxiosError(500, "/api/emailing/stats");
      expect(shouldRetryQuery(0, serverError)).toBe(true);
      expect(shouldRetryQuery(2, serverError)).toBe(true);
      expect(shouldRetryQuery(3, serverError)).toBe(false);
    });
  });

  describe("handleUnauthorizedResponse", () => {
    it("ignores 401 from /api/users/current auth probe without navigating", async () => {
      const navigateSpy = vi.spyOn(router, "navigate").mockResolvedValue(undefined);
      const err = createAxiosError(401, CURRENT_USER_ENDPOINT);

      await expect(handleUnauthorizedResponse(err)).rejects.toBe(err);
      expect(navigateSpy).not.toHaveBeenCalled();
    });

    it("does not interrupt an in-flight navigation to /login even when window.location is still /", async () => {
      const navigateSpy = vi.spyOn(router, "navigate").mockResolvedValue(undefined);
      vi.spyOn(router, "state", "get").mockReturnValue({
        ...router.state,
        location: { ...router.state.location, pathname: "/" },
        navigation: {
          state: "loading",
          location: { ...router.state.location, pathname: "/login" },
        } as unknown as typeof router.state.navigation,
      });

      const err = createAxiosError(401, "/api/emailing/stats");

      await expect(handleUnauthorizedResponse(err)).rejects.toBe(err);
      expect(navigateSpy).not.toHaveBeenCalled();
      expect(queryClient.getQueryData(["currentUser"])).toEqual({ data: null });
    });

    it("clears user state to null and navigates to /login once for protected API 401s", async () => {
      window.history.replaceState({}, "", "/emailing");
      const navigateSpy = vi.spyOn(router, "navigate").mockResolvedValue(undefined);
      vi.spyOn(router, "state", "get").mockReturnValue({
        ...router.state,
        location: { ...router.state.location, pathname: "/emailing" },
        navigation: {
          state: "idle",
          location: undefined,
        } as unknown as typeof router.state.navigation,
      });

      const err = createAxiosError(401, "/api/emailing/stats");

      await expect(handleUnauthorizedResponse(err)).rejects.toBe(err);
      expect(queryClient.getQueryData(["currentUser"])).toEqual({ data: null });
      expect(navigateSpy).toHaveBeenCalledWith("/login", { replace: true });
    });
  });

  describe("unauthenticated and authenticated loader flow", () => {
    it("performs a single 401 request on / and renders /login without looping", async () => {
      const getSpy = vi
        .spyOn(axios, "get")
        .mockRejectedValue(createAxiosError(401, CURRENT_USER_ENDPOINT));

      const memoryRouter = createMemoryRouter(
        [
          {
            HydrateFallback: RouterHydrateFallback,
            children: [
              {
                path: "/login",
                element: <div>Login Page Rendered</div>,
                loader: userMustNotBeAuthedLoader,
              },
              {
                path: "/",
                element: <div>Protected Home</div>,
                loader: userMustBeAuthedLoader,
              },
            ],
          },
        ],
        { initialEntries: ["/"] },
      );

      render(
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={memoryRouter} />
        </QueryClientProvider>,
      );

      await waitFor(() => {
        expect(screen.getByText("Login Page Rendered")).toBeTruthy();
      });

      // Single 401 request instead of an infinite loop or redundant second fetch
      expect(getSpy).toHaveBeenCalledTimes(1);
      expect(getSpy).toHaveBeenCalledWith(CURRENT_USER_ENDPOINT);
      expect(memoryRouter.state.location.pathname).toBe("/login");
    });

    it("redirects authenticated users from /login to / with a single user fetch", async () => {
      const getSpy = vi.spyOn(axios, "get").mockResolvedValue({
        data: {
          _id: "u1",
          fullname: "Admin User",
          email: "admin@amcoeur.org",
          permissions: [UserRole.ADMIN],
        },
      });

      const memoryRouter = createMemoryRouter(
        [
          {
            HydrateFallback: RouterHydrateFallback,
            children: [
              {
                path: "/login",
                element: <div>Login Page Rendered</div>,
                loader: userMustNotBeAuthedLoader,
              },
              {
                path: "/",
                element: <div>Protected Home</div>,
                loader: userMustBeAuthedLoader,
              },
            ],
          },
        ],
        { initialEntries: ["/login"] },
      );

      render(
        <QueryClientProvider client={queryClient}>
          <RouterProvider router={memoryRouter} />
        </QueryClientProvider>,
      );

      await waitFor(() => {
        expect(screen.getByText("Protected Home")).toBeTruthy();
      });

      expect(getSpy).toHaveBeenCalledTimes(1);
      expect(memoryRouter.state.location.pathname).toBe("/");
    });
  });
});
