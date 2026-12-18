import axios from "axios";
import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";

import { css } from "../../../styled-system/css";
import { OvhSyncSection } from "../components/OvhSyncSection";
import { RgpdAlertBanner } from "../components/RgpdAlertBanner";
import { StatsGrid } from "../components/StatsGrid";
import {
  useGetMailingListStats,
  usePurgeUnsubscribed,
  useSyncStatus,
} from "../hooks/useContacts";

const PURGE_JOB_KEY = "amcoeur_active_purge_job";

function EmailingDashboard() {
  const { t } = useTranslation();
  const [alreadyCleanNotice, setAlreadyCleanNotice] = useState(false);
  const [purgeErrorMessage, setPurgeErrorMessage] = useState<string | null>(
    null,
  );

  // Targeted RGPD purge job tracking
  const [activePurgeJobId, setActivePurgeJobId] = useState<string | null>(() =>
    localStorage.getItem(PURGE_JOB_KEY),
  );
  const {
    data: purgeJobStatus,
    isError: isPurgeJobStatusError,
    error: purgeJobStatusError,
  } = useSyncStatus(activePurgeJobId);

  // Clean up expired Redis purge job IDs (404) from localStorage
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

  const { data: statsData, isPending: isPendingStats } =
    useGetMailingListStats();
  const purgeMutation = usePurgeUnsubscribed();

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
          const responseData = error.response.data as
            | { activeJobId?: string }
            | undefined;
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

  const stats = statsData || {
    ovh: { count: 0, name: "" },
    db: { contactsCount: 0, unsubscribesCount: 0 },
    audit: undefined,
  };

  const unsubscribedInOvh = stats.audit?.unsubscribedInOvh ?? [];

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

      <OvhSyncSection />
    </div>
  );
}

const containerStyle = css({
  display: "flex",
  flexDirection: "column",
  gap: "2rem",
});

export default EmailingDashboard;
