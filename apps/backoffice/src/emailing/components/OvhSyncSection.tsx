import axios from "axios";
import { UploadCloud } from "lucide-react";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { css } from "../../../styled-system/css";
import Button from "../../global/components/atoms/Button/Button";
import Card from "../../global/components/atoms/Card/Card";
import Spinner from "../../global/components/atoms/Spinner/Spinner";
import Modal from "../../global/components/molecules/Modal/Modal";
import { useSyncStatus, useSyncWithOVH } from "../hooks/useContacts";
import {
  isSyncDryRunResponse,
  isSyncStartResponse,
  SyncOptions,
  SyncPreviewBuckets,
  SyncSummary,
} from "../types";
import { SyncPreview } from "./SyncPreview";
import { SyncProgress } from "./SyncProgress";

const SYNC_JOB_KEY = "amcoeur_active_sync_job";

const DEFAULT_SYNC_OPTIONS: SyncOptions = {
  removeUnsubscribed: true,
  addLocalContacts: true,
  ovhOnlyAction: "ignore",
};

const EMPTY_SUMMARY: SyncSummary = {
  toAddCount: 0,
  toRemoveCount: 0,
  ovhOnlyCount: 0,
  ignoredUnsubscribedCount: 0,
  invalidLocalContactsCount: 0,
  alreadyInOvhCount: 0,
};

const EMPTY_BUCKETS: SyncPreviewBuckets = {
  toAdd: [],
  unsubscribedToRemove: [],
  ovhOnly: [],
  ignoredUnsubscribed: [],
  invalidLocalContacts: [],
};

const extractSyncErrorMessage = (error: unknown, fallback: string): string => {
  if (axios.isAxiosError(error)) {
    const data: unknown = error.response?.data;
    if (typeof data === "string" && data.trim()) {
      return data;
    }
    if (
      typeof data === "object" &&
      data !== null &&
      "message" in data &&
      typeof (data as { message: unknown }).message === "string"
    ) {
      return (data as { message: string }).message;
    }
  }
  return fallback;
};

export const OvhSyncSection = () => {
  const { t } = useTranslation();
  const [showSyncPreview, setShowSyncPreview] = useState(false);
  const [syncOptions, setSyncOptions] =
    useState<SyncOptions>(DEFAULT_SYNC_OPTIONS);
  const [isSyncModalOpen, setIsSyncModalOpen] = useState(false);

  const [activeJobId, setActiveJobId] = useState<string | null>(() =>
    localStorage.getItem(SYNC_JOB_KEY),
  );
  const {
    data: jobStatus,
    isError: isJobStatusError,
    error: jobStatusError,
  } = useSyncStatus(activeJobId);

  const syncMutation = useSyncWithOVH();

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

  const syncSummary = isSyncDryRunResponse(syncMutation.data)
    ? syncMutation.data.summary
    : EMPTY_SUMMARY;
  const syncBuckets = isSyncDryRunResponse(syncMutation.data)
    ? syncMutation.data.buckets
    : EMPTY_BUCKETS;

  const plannedAddCount = syncOptions.addLocalContacts
    ? syncBuckets.toAdd.length
    : 0;
  const plannedRemoveUnsubCount = syncOptions.removeUnsubscribed
    ? syncBuckets.unsubscribedToRemove.length
    : 0;
  const plannedRepatriateCount =
    syncOptions.ovhOnlyAction === "repatriate_to_local"
      ? syncBuckets.ovhOnly.length
      : 0;
  const plannedRemoveOvhOnlyCount =
    syncOptions.ovhOnlyAction === "remove_from_ovh"
      ? syncBuckets.ovhOnly.length
      : 0;
  const plannedTotalActions =
    plannedAddCount +
    plannedRemoveUnsubCount +
    plannedRepatriateCount +
    plannedRemoveOvhOnlyCount;

  return (
    <Card
      title={t("emailing.syncCenter.sectionTitle")}
      description={t("emailing.syncCenter.sectionDescription")}
      icon={<UploadCloud size={24} color="#e11d48" />}
    >
      {!activeJobId ? (
        <>
          {!showSyncPreview ? (
            <div>
              <Button
                color="success"
                onClick={handlePrepareSync}
                disabled={syncMutation.isPending}
                bold
              >
                <UploadCloud
                  size={18}
                  className={css({ marginRight: "0.5rem" })}
                />
                {t("emailing.syncCenter.prepareButton")}
              </Button>
            </div>
          ) : (
            <SyncPreview
              summary={syncSummary}
              buckets={syncBuckets}
              options={syncOptions}
              onChangeOptions={setSyncOptions}
              onLaunch={() => setIsSyncModalOpen(true)}
              onCancel={handleCancelSync}
              isLoading={syncMutation.isPending}
            />
          )}
        </>
      ) : (
        <SyncProgress
          jobStatus={jobStatus || null}
          onClose={handleCloseSyncStatus}
        />
      )}

      {syncMutation.isPending && !activeJobId && (
        <div className={loadingRowStyle}>
          <Spinner size={20} color="#e11d48" inline />
          <span>{t("emailing.syncCenter.analyzing")}</span>
        </div>
      )}

      {!syncMutation.isPending && syncMutation.isError && !activeJobId && (
        <div className={errorStyle} role="alert">
          {extractSyncErrorMessage(
            syncMutation.error,
            t("emailing.syncCenter.genericError"),
          )}
        </div>
      )}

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
    </Card>
  );
};

const loadingRowStyle = css({
  display: "flex",
  alignItems: "center",
  gap: "0.5rem",
  fontSize: "sm",
  color: "amcoeurRose",
});

const errorStyle = css({
  padding: "0.75rem 1rem",
  borderRadius: "10px",
  backgroundColor: "rgba(239, 68, 68, 0.1)",
  border: "1px solid rgba(239, 68, 68, 0.35)",
  color: "#fca5a5",
  fontSize: "xs",
});
