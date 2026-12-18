import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { renderHook, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as contactApi from "../../api/contact";
import { useSyncStatus, useSyncWithOVH } from "../useContacts";

vi.mock("../../api/contact", () => ({
  addOvhSubscriber: vi.fn(),
  addUnsubscribe: vi.fn(),
  bulkRemoveOvhSubscribers: vi.fn(),
  createContact: vi.fn(),
  deleteContact: vi.fn(),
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

const createWrapper = (queryClient: QueryClient) => {
  return function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
    );
  };
};

describe("useContacts emailing hooks", () => {
  let queryClient: QueryClient;

  beforeEach(() => {
    vi.clearAllMocks();
    queryClient = new QueryClient({
      defaultOptions: {
        queries: { retry: false },
        mutations: { retry: false },
      },
    });
  });

  it("does not invalidate mailing-list-stats prematurely when starting a sync job", async () => {
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    vi.mocked(contactApi.syncWithOVH).mockResolvedValue({
      message: "Synchronisation lancée en arrière-plan",
      jobId: "job-1",
    });

    const { result } = renderHook(() => useSyncWithOVH(), {
      wrapper: createWrapper(queryClient),
    });

    await result.current.mutateAsync(false);

    expect(contactApi.syncWithOVH).toHaveBeenCalledWith(false);
    expect(invalidateSpy).not.toHaveBeenCalled();
  });

  it("invalidates mailing-list-stats and contacts once when sync job completes", async () => {
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    vi.mocked(contactApi.getSyncStatus).mockResolvedValue({
      id: "job-42",
      status: "completed",
      total: 3,
      processed: 3,
      added: 2,
      removed: 1,
      repatriated: 0,
      errors: 0,
    });

    const { result, rerender } = renderHook(
      ({ jobId }: { jobId: string | null }) => useSyncStatus(jobId),
      {
        initialProps: { jobId: "job-42" },
        wrapper: createWrapper(queryClient),
      },
    );

    await waitFor(() => {
      expect(result.current.data?.status).toBe("completed");
    });

    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ["mailing-list-stats"],
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ["contacts"],
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ["ovh-subscribers"],
    });
    expect(invalidateSpy).toHaveBeenCalledWith({
      queryKey: ["unsubscribes"],
    });
    expect(invalidateSpy).toHaveBeenCalledTimes(4);

    // Re-rendering on the same completed jobId must not re-invalidate repeatedly
    rerender({ jobId: "job-42" });
    expect(invalidateSpy).toHaveBeenCalledTimes(4);
  });

  it("does not invalidate stats while sync job is still processing", async () => {
    const invalidateSpy = vi.spyOn(queryClient, "invalidateQueries");
    vi.mocked(contactApi.getSyncStatus).mockResolvedValue({
      id: "job-99",
      status: "processing",
      total: 10,
      processed: 4,
      added: 4,
      removed: 0,
      repatriated: 0,
      errors: 0,
    });

    const { result } = renderHook(() => useSyncStatus("job-99"), {
      wrapper: createWrapper(queryClient),
    });

    await waitFor(() => {
      expect(result.current.data?.status).toBe("processing");
    });

    expect(invalidateSpy).not.toHaveBeenCalled();
  });
});
