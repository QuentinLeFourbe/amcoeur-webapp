import axios from "axios";
import { useEffect, useMemo, useState } from "react";
import { useTranslation } from "react-i18next";

import { css } from "../../../styled-system/css";
import Modal from "../../global/components/molecules/Modal/Modal";
import { exportContacts, exportOVHList, exportUnsubscribes } from "../api/contact";
import { LocalContactsCard } from "../components/LocalContactsCard";
import { OvhMailingListCard } from "../components/OvhMailingListCard";
import { RgpdAlertBanner } from "../components/RgpdAlertBanner";
import { StatsGrid } from "../components/StatsGrid";
import {
  useGetMailingListStats,
  useImportContacts,
  usePurgeUnsubscribed,
  useRefreshMailingList,
  useRemoveSubscriber,
  useSyncStatus,
  useSyncWithOVH,
} from "../hooks/useContacts";
import {
  isSyncDryRunResponse,
  isSyncStartResponse,
  SyncOptions,
} from "../types";

const SYNC_JOB_KEY = "amcoeur_active_sync_job";
const PURGE_JOB_KEY = "amcoeur_active_purge_job";

const DEFAULT_SYNC_OPTIONS: SyncOptions = {
  removeUnsubscribed: true,
  addLocalContacts: true,
  ovhOnlyAction: "ignore",
};

function EmailingDashboard() {
  const { t } = useTranslation();
  const [searchQuery, setSearchQuery] = useState("");
  const [showSyncPreview, setShowSyncPreview] = useState(false);
  const [syncOptions, setSyncOptions] =
    useState<SyncOptions>(DEFAULT_SYNC_OPTIONS);
  const [emailToRemove, setEmailToRemove] = useState<string | null>(null);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);
  const [alreadyCleanNotice, setAlreadyCleanNotice] = useState(false);
  const [purgeErrorMessage, setPurgeErrorMessage] = useState<string | null>(null);

  // Background sync job tracking
  const [activeJobId, setActiveJobId] = useState<string | null>(() =>
    localStorage.getItem(SYNC_JOB_KEY),
  );
  const {
    data: jobStatus,
    isError: isJobStatusError,
    error: jobStatusError,
  } = useSyncStatus(activeJobId);

  // Targeted RGPD purge job tracking
  const [activePurgeJobId, setActivePurgeJobId] = useState<string | null>(() =>
    localStorage.getItem(PURGE_JOB_KEY),
  );
  const {
    data: purgeJobStatus,
    isError: isPurgeJobStatusError,
    error: purgeJobStatusError,
  } = useSyncStatus(activePurgeJobId);

  // Clean up expired Redis job IDs (404) from localStorage
  useEffect(() => {
    if (
      activeJobId &&
      isJobStatusError &&
      axios.isAxiosError(jobStatusError) &&
      jobStatusError.response?.status === 404
    ) {
      setActiveJobId(null);
      localStorage.removeItem(SYNC_JOB_KEY);
    }
  }, [activeJobId, isJobStatusError, jobStatusError]);

  useEffect(() => {
    if (
      activePurgeJobId &&
      isPurgeJobStatusError &&
      axios.isAxiosError(purgeJobStatusError) &&
      purgeJobStatusError.response?.status === 404
    ) {
      setActivePurgeJobId(null);
      localStorage.removeItem(PURGE_JOB_KEY);
    }
  }, [activePurgeJobId, isPurgeJobStatusError, purgeJobStatusError]);

  // Queries & Mutations (native TanStack Query v5)
  const { data: statsData, isPending: isPendingStats } = useGetMailingListStats();
  const refreshMutation = useRefreshMailingList();
  const syncMutation = useSyncWithOVH();
  const purgeMutation = usePurgeUnsubscribed();
  const removeMutation = useRemoveSubscriber();
  const importMutation = useImportContacts();

  // Handlers
  const handleRefresh = () => {
    refreshMutation.mutate();
  };

  const handleImport = (file: File) => {
    importMutation.mutate(file);
  };

  const handlePrepareSync = () => {
    setSyncOptions(DEFAULT_SYNC_OPTIONS);
    syncMutation.mutate(
      { dryRun: true },
      {
        onSuccess: () => setShowSyncPreview(true),
      },
    );
  };

  const handleCommitSync = () => {
    syncMutation.mutate(
      { dryRun: false, options: syncOptions },
      {
        onSuccess: (data) => {
          if (isSyncStartResponse(data)) {
            setActiveJobId(data.jobId);
            localStorage.setItem(SYNC_JOB_KEY, data.jobId);
            setIsSyncModalOpen(false);
          }
        },
        onError: (error) => {
          // Attach to already running job on 409 Conflict
          if (axios.isAxiosError(error) && error.response?.status === 409) {
            const responseData = error.response.data as
              | { activeJobId?: string }
              | undefined;
            if (responseData?.activeJobId) {
              setActiveJobId(responseData.activeJobId);
              localStorage.setItem(SYNC_JOB_KEY, responseData.activeJobId);
              setIsSyncModalOpen(false);
            }
          }
        },
      },
    );
  };

  const handleConfirmPurge = () => {
    setPurgeErrorMessage(null);
    setAlreadyCleanNotice(false);
    purgeMutation.mutate(undefined, {
      onSuccess: (data) => {
        if (data.jobId) {
          setActivePurgeJobId(data.jobId);
          localStorage.setItem(PURGE_JOB_KEY, data.jobId);
        } else {
          setAlreadyCleanNotice(true);
        }
      },
      onError: (error) => {
        if (axios.isAxiosError(error) && error.response?.status === 409) {
          const responseData = error.response.data as { activeJobId?: string } | undefined;
          if (responseData?.activeJobId) {
            setActivePurgeJobId(responseData.activeJobId);
            localStorage.setItem(PURGE_JOB_KEY, responseData.activeJobId);
            return;
          }
        }
        setPurgeErrorMessage(t("emailing.rgpdBanner.purgeError"));
      },
    });
  };

  const handleClosePurgeStatus = () => {
    setActivePurgeJobId(null);
    localStorage.removeItem(PURGE_JOB_KEY);
    setAlreadyCleanNotice(false);
    setPurgeErrorMessage(null);
    purgeMutation.reset();
  };

  const handleCancelSync = () => {
    setShowSyncPreview(false);
    setSyncOptions(DEFAULT_SYNC_OPTIONS);
    syncMutation.reset();
  };

  const handleCloseSyncStatus = () => {
    setActiveJobId(null);
    localStorage.removeItem(SYNC_JOB_KEY);
    setShowSyncPreview(false);
    setSyncOptions(DEFAULT_SYNC_OPTIONS);
    syncMutation.reset();
  };

  const handleRemove = () => {
    if (emailToRemove) {
      removeMutation.mutate(emailToRemove, {
        onSuccess: () => setEmailToRemove(null),
      });
    }
  };

  const stats = statsData || {
    ovh: { count: 0, emails: [] as string[], name: "" },
    db: { contactsCount: 0, unsubscribesCount: 0 },
    audit: undefined,
  };

  const unsubscribedInOvh = stats.audit?.unsubscribedInOvh ?? [];

  const syncBuckets = isSyncDryRunResponse(syncMutation.data)
    ? syncMutation.data.buckets
    : undefined;

  const plannedAddCount = syncOptions.addLocalContacts
    ? (syncBuckets?.toAdd.length ?? 0)
    : 0;
  const plannedRemoveUnsubCount = syncOptions.removeUnsubscribed
    ? (syncBuckets?.unsubscribedToRemove.length ?? 0)
    : 0;
  const plannedRepatriateCount =
    syncOptions.ovhOnlyAction === "repatriate_to_local"
      ? (syncBuckets?.ovhOnly.length ?? 0)
      : 0;
  const plannedRemoveOvhOnlyCount =
    syncOptions.ovhOnlyAction === "remove_from_ovh"
      ? (syncBuckets?.ovhOnly.length ?? 0)
      : 0;
  const plannedTotalActions =
    plannedAddCount +
    plannedRemoveUnsubCount +
    plannedRepatriateCount +
    plannedRemoveOvhOnlyCount;

  const filteredEmails = useMemo(() => {
    if (!searchQuery) return [];
    return stats.ovh.emails.filter((email) =>
      email.toLowerCase().includes(searchQuery.toLowerCase()),
    );
  }, [searchQuery, stats.ovh.emails]);

  return (
    <div className={containerStyle}>
      <RgpdAlertBanner
        unsubscribedInOvh={unsubscribedInOvh}
        isPurging={purgeMutation.isPending}
        purgeErrorMessage={purgeErrorMessage}
        alreadyCleanNotice={alreadyCleanNotice}
        activePurgeJobId={activePurgeJobId}
        purgeJobStatus={purgeJobStatus || null}
        onConfirmPurge={handleConfirmPurge}
        onClosePurgeStatus={handleClosePurgeStatus}
      />

      <StatsGrid stats={stats} isLoading={isPendingStats} />

      <div className={mainGridStyle}>
        <LocalContactsCard
          importMutation={importMutation}
          syncMutation={syncMutation}
          syncOptions={syncOptions}
          onChangeSyncOptions={setSyncOptions}
          onImport={handleImport}
          onExport={exportContacts}
          onPrepareSync={handlePrepareSync}
          onLaunchSync={() => setIsSyncModalOpen(true)}
          onCancelSync={handleCancelSync}
          onCloseSyncStatus={handleCloseSyncStatus}
          showSyncPreview={showSyncPreview}
          activeJobId={activeJobId}
          jobStatus={jobStatus || null}
        />

        <OvhMailingListCard
          refreshMutation={refreshMutation}
          removeMutation={removeMutation}
          emailToRemove={emailToRemove}
          onRefresh={handleRefresh}
          onExportOVH={() => void exportOVHList()}
          onExportUnsubscribes={exportUnsubscribes}
          searchQuery={searchQuery}
          setSearchQuery={setSearchQuery}
          filteredEmails={filteredEmails}
          onRemoveSubscriber={setEmailToRemove}
        />
      </div>

      {/* Modals */}
      <Modal
        isVisible={isSyncModalOpen}
        onClose={() => setIsSyncModalOpen(false)}
        title={t("emailing.syncCenter.modal.title")}
        onConfirm={handleCommitSync}
        confirmText={
          syncMutation.isPending
            ? t("emailing.syncCenter.modal.confirming")
            : t("emailing.syncCenter.modal.confirm", {
                count: plannedTotalActions,
              })
        }
        isLoading={syncMutation.isPending}
        confirmDisabled={plannedTotalActions === 0}
        variant="success"
      >
        <div className={css({ display: "flex", flexDirection: "column", gap: "0.75rem" })}>
          {plannedAddCount > 0 && (
            <p className={css({ color: "green.400", fontWeight: "600" })}>
              {t("emailing.syncCenter.modal.summaryAdd", {
                count: plannedAddCount,
              })}
            </p>
          )}
          {plannedRemoveUnsubCount > 0 && (
            <p className={css({ color: "red.400", fontWeight: "600" })}>
              {t("emailing.syncCenter.modal.summaryRemoveUnsub", {
                count: plannedRemoveUnsubCount,
              })}
            </p>
          )}
          {plannedRepatriateCount > 0 && (
            <p className={css({ color: "#60a5fa", fontWeight: "600" })}>
              {t("emailing.syncCenter.modal.summaryRepatriate", {
                count: plannedRepatriateCount,
              })}
            </p>
          )}
          {plannedRemoveOvhOnlyCount > 0 && (
            <p className={css({ color: "orange.400", fontWeight: "600" })}>
              {t("emailing.syncCenter.modal.summaryRemoveOvhOnly", {
                count: plannedRemoveOvhOnlyCount,
              })}
            </p>
          )}
          <p className={css({ fontSize: "xs", fontStyle: "italic", color: "rgba(255,255,255,0.5)" })}>
            {t("emailing.syncCenter.modal.hint")}
          </p>
        </div>
      </Modal>

      <Modal
        isVisible={!!emailToRemove}
        onClose={() => setEmailToRemove(null)}
        title="Supprimer un abonné"
        onConfirm={handleRemove}
        confirmText="Supprimer"
        isLoading={removeMutation.isPending}
        variant="danger"
      >
        <p>
          Voulez-vous vraiment supprimer <strong>{emailToRemove}</strong> de la liste de diffusion OVH ?
        </p>
        <p className={css({ marginTop: "0.5rem", fontSize: "xs", fontStyle: "italic" })}>
          L'abonné sera également marqué comme désinscrit dans votre base locale.
        </p>
      </Modal>
    </div>
  );
}

const containerStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "2rem",
});

const mainGridStyle = css({
  display: "grid",
  gridTemplateColumns: "1fr",
  gap: "2rem",
  xl: {
    gridTemplateColumns: "1fr 1fr",
  },
});

export default EmailingDashboard;
